# -*- coding: utf-8 -*-
"""端到端全流程测试"""
import requests, json, sys

B = "http://127.0.0.1:8888"
ok = 0; fail = 0

def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1; print(f"  ✅ {name} {extra}")
    else:
        fail += 1; print(f"  ❌ {name} {extra}")

def api(method, path, token=None, **kw):
    h = {}
    if token: h["Authorization"] = "Bearer " + token
    r = requests.request(method, B + path, headers=h, timeout=10, **kw)
    try: return r.status_code, r.json()
    except: return r.status_code, {}

print("\n========== 1. 认证流程 ==========")
# 注册新用户
import random
uname = "testuser" + str(random.randint(1000, 9999))
sc, r = api("POST", "/api/auth/register", json={"username": uname, "password": "test123", "nickname": "测试用户"})
check("注册新用户", r.get("code") == 0, f"({uname})")
new_token = r["data"]["token"]; new_uid = r["data"]["user"]["id"]

# 重复注册应失败
sc, r = api("POST", "/api/auth/register", json={"username": uname, "password": "test123"})
check("重复用户名被拒绝", r.get("code") != 0)

# 登录
sc, r = api("POST", "/api/auth/login", json={"username": "alice", "password": "123456"})
check("alice 登录", r.get("code") == 0)
alice_t = r["data"]["token"]; alice_id = r["data"]["user"]["id"]

sc, r = api("POST", "/api/auth/login", json={"username": "bob", "password": "123456"})
bob_t = r["data"]["token"]; bob_id = r["data"]["user"]["id"]
check("bob 登录", r.get("code") == 0)

# 错误密码
sc, r = api("POST", "/api/auth/login", json={"username": "alice", "password": "wrong"})
check("错误密码被拒绝", r.get("code") != 0)

# 获取当前用户
sc, r = api("GET", "/api/auth/me", alice_t)
check("获取当前用户信息", r.get("code") == 0 and r["data"]["username"] == "alice")

print("\n========== 2. 商品流程 ==========")
sc, r = api("GET", "/api/products?size=5")
check("商品列表", r.get("code") == 0 and len(r["data"]["list"]) > 0, f"共{r['data']['total']}件")

sc, r = api("GET", "/api/products?kw=iPhone")
check("关键词搜索", r.get("code") == 0 and r["data"]["total"] >= 1, f"找到{r['data']['total']}件")

sc, r = api("GET", "/api/products?category=1&sort=price_asc")
check("分类+排序筛选", r.get("code") == 0)

sc, r = api("GET", "/api/products?min_price=100&max_price=1000")
check("价格区间筛选", r.get("code") == 0)

# 发布商品
sc, r = api("POST", "/api/products", alice_t, json={
    "title": "测试商品-机械键盘", "price": 299, "original_price": 599,
    "category_id": 1, "condition": "九成新", "description": "手感极佳",
    "location": "北京", "images": ["https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=800"],
    "tags": ["键盘", "机械"]
})
check("发布商品", r.get("code") == 0)
new_pid = r["data"]["id"]

sc, r = api("GET", f"/api/products/{new_pid}")
check("商品详情", r.get("code") == 0 and r["data"]["title"] == "测试商品-机械键盘")

# 编辑商品
sc, r = api("PUT", f"/api/products/{new_pid}", alice_t, json={"price": 259})
check("编辑商品", r.get("code") == 0)

# 点赞
sc, r = api("POST", f"/api/products/{new_pid}/like", bob_t)
check("点赞商品", r.get("code") == 0 and r["data"]["liked"] == True)

# 收藏
sc, r = api("POST", f"/api/favorites/{new_pid}", bob_t)
check("收藏商品", r.get("code") == 0 and r["data"]["favorited"] == True)

sc, r = api("GET", "/api/favorites", bob_t)
check("收藏列表", r.get("code") == 0 and any(p["id"] == new_pid for p in r["data"]))

print("\n========== 3. 购物车 & 订单 ==========")
sc, r = api("POST", "/api/cart", bob_t, json={"product_id": new_pid, "quantity": 1})
check("加入购物车", r.get("code") == 0)

sc, r = api("GET", "/api/cart", bob_t)
check("查看购物车", r.get("code") == 0 and r["data"]["count"] >= 1)

# 下单
sc, r = api("POST", "/api/orders", bob_t, json={"product_id": new_pid, "quantity": 1, "address": "上海市浦东新区"})
check("创建订单", r.get("code") == 0, f"订单号 {r['data']['order_no'] if r.get('code')==0 else r.get('msg')}")
oid = r["data"]["order_id"] if r.get("code") == 0 else None

if oid:
    sc, r = api("GET", f"/api/orders/{oid}", bob_t)
    check("订单详情", r.get("code") == 0 and r["data"]["status"] == "pending")

    sc, r = api("PUT", f"/api/orders/{oid}/status", bob_t, json={"status": "paid"})
    check("买家付款", r.get("code") == 0)

    sc, r = api("PUT", f"/api/orders/{oid}/status", alice_t, json={"status": "shipped"})
    check("卖家发货", r.get("code") == 0)

    sc, r = api("PUT", f"/api/orders/{oid}/status", bob_t, json={"status": "completed"})
    check("买家确认收货", r.get("code") == 0)

    # 评价
    sc, r = api("POST", "/api/reviews", bob_t, json={"order_id": oid, "rating": 5, "content": "卖家很好，商品很棒！"})
    check("提交评价", r.get("code") == 0)

    sc, r = api("GET", f"/api/users/{alice_id}/reviews")
    check("查看卖家评价", r.get("code") == 0 and len(r["data"]) >= 1)

# 不能买自己的商品
sc, r = api("POST", "/api/orders", alice_t, json={"product_id": new_pid, "quantity": 1, "address": "x"})
check("禁止购买自己商品", r.get("code") != 0)

print("\n========== 4. 用户中心 ==========")
sc, r = api("GET", f"/api/users/{alice_id}")
check("用户主页", r.get("code") == 0 and "stats" in r["data"])

sc, r = api("PUT", "/api/users/me", bob_t, json={"bio": "我是测试用户"})
check("更新资料", r.get("code") == 0)

sc, r = api("POST", "/api/users/me/recharge", bob_t, json={"amount": 5000})
check("账户充值", r.get("code") == 0, f"余额 ¥{r['data']['balance'] if r.get('code')==0 else ''}")

sc, r = api("GET", "/api/users/me/stats", bob_t)
check("用户统计", r.get("code") == 0)

sc, r = api("GET", "/api/users/me/history", bob_t)
check("浏览历史", r.get("code") == 0)

print("\n========== 5. 通知 & 聊天 ==========")
sc, r = api("GET", "/api/notifications", alice_t)
check("通知列表", r.get("code") == 0 and "unread" in r["data"])

sc, r = api("POST", "/api/chat/send", bob_t, json={"receiver_id": alice_id, "content": "你好，测试消息"})
check("发送聊天消息", r.get("code") == 0)

sc, r = api("GET", "/api/chat/conversations", bob_t)
check("会话列表", r.get("code") == 0 and len(r["data"]) >= 1)

sc, r = api("GET", f"/api/chat/history?peer_id={alice_id}", bob_t)
check("聊天记录", r.get("code") == 0 and len(r["data"]) >= 1)

print("\n========== 6. 管理后台 ==========")
sc, r = api("POST", "/api/auth/login", json={"username": "admin", "password": "admin123"})
admin_t = r["data"]["token"]
check("管理员登录", r.get("code") == 0)

sc, r = api("GET", "/api/admin/stats", admin_t)
check("数据看板", r.get("code") == 0 and r["data"]["users"] > 0)

sc, r = api("GET", "/api/admin/users", admin_t)
check("用户管理", r.get("code") == 0)

sc, r = api("GET", "/api/admin/products", admin_t)
check("商品管理", r.get("code") == 0)

sc, r = api("GET", "/api/admin/orders", admin_t)
check("订单管理", r.get("code") == 0)

sc, r = api("PUT", f"/api/admin/products/{new_pid}/feature", admin_t, json={"featured": 1})
check("设为精选", r.get("code") == 0)

# 普通用户访问管理接口应被拒绝
sc, r = api("GET", "/api/admin/stats", bob_t)
check("普通用户禁止访问管理接口", r.get("code") == 403)

print("\n========== 7. 权限校验 ==========")
sc, r = api("GET", "/api/auth/me")
check("未登录访问受保护接口被拒", r.get("code") == 401)

sc, r = api("DELETE", f"/api/products/{new_pid}", bob_t)
check("非本人禁止删除商品", r.get("code") == 403)

# 清理测试商品
sc, r = api("DELETE", f"/api/products/{new_pid}", alice_t)
check("本人删除商品", r.get("code") == 0)

print(f"\n{'='*50}")
print(f"  测试结果: ✅ {ok} 通过  ❌ {fail} 失败")
print(f"{'='*50}\n")
sys.exit(0 if fail == 0 else 1)
