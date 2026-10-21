# -*- coding: utf-8 -*-
"""购物车 / 订单 / 支付 / 评价"""
import time
import uuid

from flask import Blueprint, request, g

import db
import utils
from utils import ok, fail, login_required

bp = Blueprint("trade", __name__, url_prefix="/api")

COMMISSION = 0.02  # 平台佣金 2%


# ---------------------------------------------------------------- 购物车
@bp.get("/cart")
@login_required
def cart_list():
    rows = db.query(
        "SELECT c.id AS cart_id, c.quantity, p.*, u.nickname AS seller_name"
        " FROM carts c JOIN products p ON c.product_id=p.id"
        " LEFT JOIN users u ON p.seller_id=u.user_id WHERE c.user_id=%s ORDER BY c.id DESC",
        (g.user["user_id"],))
    from routes_product import serialize
    items = []
    total = 0.0
    for r in rows:
        s = serialize(r)
        s["cart_id"] = r["cart_id"]
        s["quantity"] = r["quantity"]
        total += s["price"] * r["quantity"]
        items.append(s)
    return ok({"list": items, "total": round(total, 2), "count": len(items)})


@bp.post("/cart")
@login_required
def cart_add():
    data = request.get_json(silent=True) or {}
    pid = int(data.get("product_id") or 0)
    qty = max(1, int(data.get("quantity") or 1))
    p = db.query_one("SELECT * FROM products WHERE id=%s", (pid,))
    if not p or p["status"] != "on_sale":
        return fail("商品不存在或已下架")
    if p["seller_id"] == g.user["user_id"]:
        return fail("不能购买自己发布的商品")
    existing = db.query_one("SELECT * FROM carts WHERE user_id=%s AND product_id=%s",
                            (g.user["user_id"], pid))
    if existing:
        db.execute("UPDATE carts SET quantity=%s WHERE id=%s",
                   (min(p["stock"], existing["quantity"] + qty), existing["id"]))
    else:
        db.insert("INSERT INTO carts (user_id,product_id,quantity) VALUES (%s,%s,%s)",
                  (g.user["user_id"], pid, min(p["stock"], qty)))
    return ok(msg="已加入购物车")


@bp.put("/cart/<int:cid>")
@login_required
def cart_update(cid):
    data = request.get_json(silent=True) or {}
    qty = max(1, int(data.get("quantity") or 1))
    db.execute("UPDATE carts SET quantity=%s WHERE id=%s AND user_id=%s",
               (qty, cid, g.user["user_id"]))
    return ok(msg="已更新")


@bp.delete("/cart/<int:cid>")
@login_required
def cart_remove(cid):
    db.execute("DELETE FROM carts WHERE id=%s AND user_id=%s", (cid, g.user["user_id"]))
    return ok(msg="已移除")


@bp.delete("/cart")
@login_required
def cart_clear():
    db.execute("DELETE FROM carts WHERE user_id=%s", (g.user["user_id"],))
    return ok(msg="购物车已清空")


# ---------------------------------------------------------------- 订单
def _gen_order_no():
    return "SH" + time.strftime("%Y%m%d%H%M%S") + uuid.uuid4().hex[:6].upper()


def _create_order(buyer_id, product, qty, address, remark, cur):
    from utils import parse_images
    total = round(float(product["price"]) * qty, 2)
    imgs = parse_images(product.get("images"))
    cover = imgs[0] if imgs else ""
    cur.execute(
        "INSERT INTO orders (order_no,buyer_id,seller_id,product_id,title,image,quantity,"
        "unit_price,total_amount,status,address,remark) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,'pending',%s,%s)",
        (_gen_order_no(), buyer_id, product["seller_id"], product["id"], product["title"],
         cover, qty, float(product["price"]), total, address, remark),
    )
    return cur.lastrowid, total


@bp.post("/orders")
@login_required
def create_order():
    data = request.get_json(silent=True) or {}
    address = (data.get("address") or "").strip()
    remark = data.get("remark", "")
    if not address:
        return fail("请填写收货地址")

    # 支持直接购买 或 购物车结算
    buy_items = []
    if data.get("cart_ids"):
        qs = ",".join(["%s"] * len(data["cart_ids"]))
        rows = db.query(
            f"SELECT c.id AS cart_id, c.quantity, p.* FROM carts c JOIN products p ON c.product_id=p.id"
            f" WHERE c.user_id=%s AND c.id IN ({qs})",
            [g.user["user_id"]] + list(data["cart_ids"]))
        buy_items = [(r, r["quantity"]) for r in rows]
    else:
        pid = int(data.get("product_id") or 0)
        qty = max(1, int(data.get("quantity") or 1))
        p = db.query_one("SELECT * FROM products WHERE id=%s", (pid,))
        if p:
            buy_items = [(p, qty)]

    if not buy_items:
        return fail("没有可结算的商品")

    order_ids = []
    total_all = 0.0
    with db.Transaction() as cur:
        for product, qty in buy_items:
            cur.execute("SELECT * FROM products WHERE id=%s FOR UPDATE", (product["id"],))
            fresh = cur.fetchone()
            if not fresh or fresh["status"] != "on_sale":
                raise ValueError(f"商品「{fresh['title'] if fresh else ''}」已下架")
            if fresh["stock"] < qty:
                raise ValueError(f"商品「{fresh['title']}」库存不足")
            if fresh["seller_id"] == g.user["user_id"]:
                raise ValueError("不能购买自己发布的商品")
            oid, total = _create_order(g.user["user_id"], fresh, qty, address, remark, cur)
            order_ids.append(oid)
            total_all += total
            cur.execute("UPDATE products SET stock=stock-%s WHERE id=%s", (qty, fresh["id"]))
            cur.execute("DELETE FROM carts WHERE user_id=%s AND product_id=%s",
                        (g.user["user_id"], fresh["id"]))
            cur.execute("SELECT seller_id,title FROM products WHERE id=%s", (fresh["id"],))
            seller = cur.fetchone()
            utils.notify(seller["seller_id"], "order", "你有一笔新订单 🎉",
                         f"买家已下单「{fresh['title']}」，请及时处理。")
    utils.audit(g.user["user_id"], "create_order", ",".join(map(str, order_ids)))
    return ok({"order_ids": order_ids, "total": round(total_all, 2)}, "下单成功，请尽快付款")


@bp.get("/orders")
@login_required
def order_list():
    role = request.args.get("role", "buyer")
    status = request.args.get("status", "")
    where = ["o.buyer_id=%s"] if role == "buyer" else ["o.seller_id=%s"]
    params = [g.user["user_id"]]
    if status:
        where.append("o.status=%s")
        params.append(status)
    rows = db.query(
        f"SELECT o.*, u.nickname AS peer_name, u.avatar AS peer_avatar,"
        f" (SELECT COUNT(*) FROM reviews r WHERE r.order_id=o.id) AS reviewed"
        f" FROM orders o LEFT JOIN users u ON u.user_id="
        f" {'o.seller_id' if role=='buyer' else 'o.buyer_id'}"
        f" WHERE {' AND '.join(where)} ORDER BY o.id DESC LIMIT 200", params)
    for r in rows:
        r["total_amount"] = float(r["total_amount"])
        r["unit_price"] = float(r["unit_price"])
        for k in ("created_at", "paid_at", "shipped_at", "finished_at"):
            r[k] = str(r[k]) if r[k] else None
    counts = db.query_one(
        "SELECT"
        " SUM(status='pending') AS pending, SUM(status='paid') AS paid,"
        " SUM(status='shipped') AS shipped, SUM(status='completed') AS completed"
        f" FROM orders WHERE {'buyer_id' if role=='buyer' else 'seller_id'}=%s",
        (g.user["user_id"],))
    return ok({"list": rows, "counts": {k: int(v or 0) for k, v in counts.items()}})


@bp.get("/orders/<int:oid>")
@login_required
def order_detail(oid):
    o = db.query_one(
        "SELECT o.*, su.nickname AS seller_name, su.avatar AS seller_avatar,"
        " bu.nickname AS buyer_name, bu.avatar AS buyer_avatar"
        " FROM orders o LEFT JOIN users su ON o.seller_id=su.user_id"
        " LEFT JOIN users bu ON o.buyer_id=bu.user_id WHERE o.id=%s", (oid,))
    if not o or (o["buyer_id"] != g.user["user_id"] and o["seller_id"] != g.user["user_id"]
                 and g.user["role"] != "admin"):
        return fail("订单不存在", code=404)
    o["total_amount"] = float(o["total_amount"])
    o["unit_price"] = float(o["unit_price"])
    for k in ("created_at", "paid_at", "shipped_at", "finished_at"):
        o[k] = str(o[k]) if o[k] else None
    o["review"] = db.query_one("SELECT * FROM reviews WHERE order_id=%s", (oid,))
    return ok(o)


@bp.put("/orders/<int:oid>/status")
@login_required
def order_status(oid):
    data = request.get_json(silent=True) or {}
    action = data.get("action")
    o = db.query_one("SELECT * FROM orders WHERE id=%s", (oid,))
    if not o:
        return fail("订单不存在", code=404)
    uid = g.user["user_id"]
    is_buyer, is_seller = o["buyer_id"] == uid, o["seller_id"] == uid
    if not (is_buyer or is_seller or g.user["role"] == "admin"):
        return fail("无权操作该订单", code=403)

    with db.Transaction() as cur:
        cur.execute("SELECT * FROM orders WHERE id=%s FOR UPDATE", (oid,))
        o = cur.fetchone()
        if action == "pay":
            if not is_buyer:
                raise ValueError("仅买家可付款")
            if o["status"] != "pending":
                raise ValueError("订单状态不允许付款")
            cur.execute("SELECT balance FROM users WHERE user_id=%s FOR UPDATE", (uid,))
            bal = float(cur.fetchone()["balance"])
            if bal < float(o["total_amount"]):
                raise ValueError(f"余额不足，当前余额 ¥{bal:.2f}，请先充值")
            cur.execute("UPDATE users SET balance=balance-%s WHERE user_id=%s", (o["total_amount"], uid))
            cur.execute("UPDATE users SET balance=balance+%s WHERE user_id=%s",
                        (round(float(o["total_amount"]) * (1 - COMMISSION), 2), o["seller_id"]))
            cur.execute("UPDATE orders SET status='paid', paid_at=NOW() WHERE id=%s", (oid,))
            cur.execute("INSERT INTO wallet_transactions (user_id,amount,type,balance_after,remark)"
                        " VALUES (%s,%s,'支付',%s,%s)",
                        (uid, -float(o["total_amount"]), bal - float(o["total_amount"]),
                         f"购买「{o['title']}」"))
            utils.notify(o["seller_id"], "order", "订单已付款 💰",
                         f"买家已付款「{o['title']}」，请尽快发货。")
            msg = "付款成功"
        elif action == "ship":
            if not is_seller:
                raise ValueError("仅卖家可发货")
            if o["status"] != "paid":
                raise ValueError("订单未付款，无法发货")
            cur.execute("UPDATE orders SET status='shipped', shipped_at=NOW() WHERE id=%s", (oid,))
            utils.notify(o["buyer_id"], "order", "卖家已发货 🚚",
                         f"「{o['title']}」已发货，请注意查收。")
            msg = "已发货"
        elif action == "receive":
            if not is_buyer:
                raise ValueError("仅买家可确认收货")
            if o["status"] != "shipped":
                raise ValueError("订单尚未发货")
            cur.execute("UPDATE orders SET status='completed', finished_at=NOW() WHERE id=%s", (oid,))
            cur.execute("UPDATE products SET status='sold' WHERE id=%s", (o["product_id"],))
            cur.execute("UPDATE users SET credit_score=LEAST(credit_score+1,150) WHERE user_id=%s",
                        (o["seller_id"],))
            utils.notify(o["seller_id"], "order", "交易完成 ⭐",
                         f"买家已确认收货「{o['title']}」，信用分 +1，记得邀请评价。")
            msg = "确认收货，交易完成"
        elif action == "cancel":
            if o["status"] not in ("pending", "paid"):
                raise ValueError("当前状态不可取消")
            if o["status"] == "paid" and not (is_buyer or g.user["role"] == "admin"):
                raise ValueError("已付款订单需卖家或管理员操作退款")
            if o["status"] == "paid":
                cur.execute("UPDATE users SET balance=balance+%s WHERE user_id=%s",
                            (o["total_amount"], o["buyer_id"]))
                cur.execute("UPDATE users SET balance=balance-%s WHERE user_id=%s",
                            (round(float(o["total_amount"]) * (1 - COMMISSION), 2), o["seller_id"]))
                cur.execute("INSERT INTO wallet_transactions (user_id,amount,type,balance_after,remark)"
                            " SELECT user_id,%s,'退款',balance,%s FROM users WHERE user_id=%s",
                            (float(o["total_amount"]), f"退款「{o['title']}」", o["buyer_id"]))
            cur.execute("UPDATE orders SET status='cancelled' WHERE id=%s", (oid,))
            cur.execute("UPDATE products SET stock=stock+%s, status='on_sale' WHERE id=%s",
                        (o["quantity"], o["product_id"]))
            msg = "订单已取消"
        elif action == "refund":
            if o["status"] not in ("paid", "shipped"):
                raise ValueError("当前状态不可退款")
            cur.execute("UPDATE users SET balance=balance+%s WHERE user_id=%s",
                        (o["total_amount"], o["buyer_id"]))
            cur.execute("UPDATE users SET balance=balance-%s WHERE user_id=%s",
                        (round(float(o["total_amount"]) * (1 - COMMISSION), 2), o["seller_id"]))
            cur.execute("UPDATE orders SET status='refunded' WHERE id=%s", (oid,))
            cur.execute("UPDATE products SET stock=stock+%s, status='on_sale' WHERE id=%s",
                        (o["quantity"], o["product_id"]))
            utils.notify(o["buyer_id"], "order", "退款已到账 💸",
                         f"「{o['title']}」退款 ¥{float(o['total_amount']):.2f} 已退回余额。")
            msg = "退款成功"
        else:
            raise ValueError("未知操作")
    return ok(msg=msg)


@bp.post("/orders/<int:oid>/review")
@login_required
def review_order(oid):
    data = request.get_json(silent=True) or {}
    rating = min(5, max(1, int(data.get("rating") or 5)))
    content = (data.get("content") or "").strip()[:500]
    o = db.query_one("SELECT * FROM orders WHERE id=%s", (oid,))
    if not o or o["buyer_id"] != g.user["user_id"]:
        return fail("无权评价该订单", code=403)
    if o["status"] != "completed":
        return fail("订单完成后方可评价")
    if db.query_one("SELECT id FROM reviews WHERE order_id=%s", (oid,)):
        return fail("该订单已评价")
    db.insert(
        "INSERT INTO reviews (order_id,product_id,reviewer_id,reviewee_id,rating,content)"
        " VALUES (%s,%s,%s,%s,%s,%s)",
        (oid, o["product_id"], g.user["user_id"], o["seller_id"], rating, content))
    if rating >= 4:
        db.execute("UPDATE users SET credit_score=LEAST(credit_score+2,150) WHERE user_id=%s",
                   (o["seller_id"],))
    elif rating <= 2:
        db.execute("UPDATE users SET credit_score=GREATEST(credit_score-2,0) WHERE user_id=%s",
                   (o["seller_id"],))
    utils.notify(o["seller_id"], "review", "收到新的评价 ⭐",
                 f"买家给了 {rating} 星：{content[:40]}")
    return ok(msg="评价成功")


@bp.get("/reviews")
def recent_reviews():
    rows = db.query(
        "SELECT r.*, u.nickname, u.avatar, p.title AS product_title"
        " FROM reviews r JOIN users u ON r.reviewer_id=u.user_id"
        " LEFT JOIN products p ON r.product_id=p.id ORDER BY r.id DESC LIMIT 12")
    for r in rows:
        r["created_at"] = str(r["created_at"])
    return ok({"list": rows})
