# -*- coding: utf-8 -*-
"""购物车 / 订单 / 评价 路由"""
import random
import string
from datetime import datetime
from flask import Blueprint, request, g

from db import query, execute
from utils import login_required, ok, err, invalidate_user_cache

bp = Blueprint("trade", __name__, url_prefix="/api")


def _product_row(p):
    if p.get("images"):
        p["images"] = [x for x in p["images"].split(",") if x]
    else:
        p["images"] = []
    p["price"] = float(p["price"])
    p["original_price"] = float(p.get("original_price") or 0)
    return p


def _gen_order_no():
    return datetime.now().strftime("%Y%m%d%H%M%S") + "".join(random.choices(string.digits, k=6))


# ---------------- 购物车 ----------------
@bp.route("/cart")
@login_required
def get_cart():
    rows = query(
        """SELECT c.id cart_id, c.quantity, p.*, u.nickname seller_name
           FROM cart c JOIN products p ON p.id=c.product_id
           LEFT JOIN users u ON u.id=p.seller_id
           WHERE c.user_id=%s ORDER BY c.created_at DESC""", (g.user["id"],),
    )
    total = 0
    for r in rows:
        _product_row(r)
        total += r["price"] * r["quantity"]
    return ok({"list": rows, "total": round(total, 2), "count": len(rows)})


@bp.route("/cart", methods=["POST"])
@login_required
def add_cart():
    d = request.get_json(silent=True) or {}
    pid = int(d.get("product_id") or 0)
    qty = max(1, int(d.get("quantity") or 1))
    if not query("SELECT id FROM products WHERE id=%s", (pid,), one=True):
        return err("商品不存在")
    ex = query("SELECT id FROM cart WHERE user_id=%s AND product_id=%s", (g.user["id"], pid), one=True)
    if ex:
        execute("UPDATE cart SET quantity=quantity+%s WHERE id=%s", (qty, ex["id"]))
    else:
        execute("INSERT INTO cart (user_id,product_id,quantity) VALUES (%s,%s,%s)", (g.user["id"], pid, qty))
    return ok(msg="已加入购物车")


@bp.route("/cart/<int:cid>", methods=["PUT"])
@login_required
def update_cart(cid):
    d = request.get_json(silent=True) or {}
    qty = max(1, int(d.get("quantity") or 1))
    execute("UPDATE cart SET quantity=%s WHERE id=%s AND user_id=%s", (qty, cid, g.user["id"]))
    return ok(msg="已更新")


@bp.route("/cart/<int:cid>", methods=["DELETE"])
@login_required
def del_cart(cid):
    execute("DELETE FROM cart WHERE id=%s AND user_id=%s", (cid, g.user["id"]))
    return ok(msg="已移除")


# ---------------- 订单 ----------------
@bp.route("/orders", methods=["POST"])
@login_required
def create_order():
    d = request.get_json(silent=True) or {}
    pid = int(d.get("product_id") or 0)
    qty = max(1, int(d.get("quantity") or 1))
    p = query("SELECT * FROM products WHERE id=%s", (pid,), one=True)
    if not p:
        return err("商品不存在")
    if p["status"] != "on_sale":
        return err("商品已下架或已售出")
    if p["seller_id"] == g.user["id"]:
        return err("不能购买自己的商品")
    amount = float(p["price"]) * qty
    buyer = query("SELECT balance FROM users WHERE id=%s", (g.user["id"],), one=True)
    if float(buyer["balance"]) < amount:
        return err("余额不足，请先充值")
    order_no = _gen_order_no()
    oid = execute(
        """INSERT INTO orders (order_no,buyer_id,seller_id,product_id,quantity,amount,address,remark)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
        (order_no, g.user["id"], p["seller_id"], pid, qty, amount,
         d.get("address", ""), d.get("remark", "")),
    )
    execute("UPDATE users SET balance=balance-%s WHERE id=%s", (amount, g.user["id"]))
    execute("UPDATE users SET balance=balance+%s WHERE id=%s", (amount, p["seller_id"]))
    execute("UPDATE products SET status='sold', stock=GREATEST(stock-%s,0) WHERE id=%s", (qty, pid))
    execute("DELETE FROM cart WHERE user_id=%s AND product_id=%s", (g.user["id"], pid))
    invalidate_user_cache(g.user["id"])
    invalidate_user_cache(p["seller_id"])
    execute("INSERT INTO notifications (user_id,type,title,content,link) VALUES (%s,%s,%s,%s,%s)",
            (p["seller_id"], "order", "您有一笔新订单 🛒",
             f"买家购买了「{p['title']}」，订单号 {order_no}", f"/order/{oid}"))
    _push_notify(p["seller_id"], "新订单", f"「{p['title']}」已售出")
    return ok({"order_id": oid, "order_no": order_no, "amount": amount}, "下单成功")


@bp.route("/orders")
@login_required
def list_orders():
    role = request.args.get("role", "buyer")
    status = request.args.get("status")
    where = ["o.buyer_id=%s" if role == "buyer" else "o.seller_id=%s"]
    args = [g.user["id"]]
    if status:
        where.append("o.status=%s")
        args.append(status)
    rows = query(
        f"""SELECT o.*, p.title product_title, p.cover product_cover, p.price product_price,
                   bu.nickname buyer_name, su.nickname seller_name
            FROM orders o
            LEFT JOIN products p ON p.id=o.product_id
            LEFT JOIN users bu ON bu.id=o.buyer_id
            LEFT JOIN users su ON su.id=o.seller_id
            WHERE {' AND '.join(where)} ORDER BY o.created_at DESC""", args,
    )
    for r in rows:
        r["amount"] = float(r["amount"])
    return ok(rows)


@bp.route("/orders/<int:oid>")
@login_required
def order_detail(oid):
    o = query(
        """SELECT o.*, p.title product_title, p.cover product_cover, p.description product_desc,
                  bu.nickname buyer_name, bu.avatar buyer_avatar,
                  su.nickname seller_name, su.avatar seller_avatar
           FROM orders o LEFT JOIN products p ON p.id=o.product_id
           LEFT JOIN users bu ON bu.id=o.buyer_id
           LEFT JOIN users su ON su.id=o.seller_id WHERE o.id=%s""", (oid,), one=True,
    )
    if not o:
        return err("订单不存在", 404)
    if o["buyer_id"] != g.user["id"] and o["seller_id"] != g.user["id"] and g.user["role"] != "admin":
        return err("无权查看", 403)
    o["amount"] = float(o["amount"])
    return ok(o)


@bp.route("/orders/<int:oid>/status", methods=["PUT"])
@login_required
def update_order_status(oid):
    d = request.get_json(silent=True) or {}
    new_status = d.get("status")
    valid = {"pending", "paid", "shipped", "completed", "cancelled", "refunded"}
    if new_status not in valid:
        return err("非法状态")
    o = query("SELECT * FROM orders WHERE id=%s", (oid,), one=True)
    if not o:
        return err("订单不存在", 404)
    if o["buyer_id"] != g.user["id"] and o["seller_id"] != g.user["id"] and g.user["role"] != "admin":
        return err("无权操作", 403)
    execute("UPDATE orders SET status=%s WHERE id=%s", (new_status, oid))
    if new_status in ("cancelled", "refunded"):
        execute("UPDATE users SET balance=balance+%s WHERE id=%s", (o["amount"], o["buyer_id"]))
        execute("UPDATE users SET balance=balance-%s WHERE id=%s", (o["amount"], o["seller_id"]))
        execute("UPDATE products SET status='on_sale' WHERE id=%s", (o["product_id"],))
        invalidate_user_cache(o["buyer_id"])
        invalidate_user_cache(o["seller_id"])
    other = o["seller_id"] if g.user["id"] == o["buyer_id"] else o["buyer_id"]
    execute("INSERT INTO notifications (user_id,type,title,content,link) VALUES (%s,%s,%s,%s,%s)",
            (other, "order", "订单状态更新", f"订单 {o['order_no']} 状态变更为 {new_status}", f"/order/{oid}"))
    _push_notify(other, "订单更新", f"订单 {o['order_no']} → {new_status}")
    return ok(msg="状态已更新")


# ---------------- 评价 ----------------
@bp.route("/reviews", methods=["POST"])
@login_required
def create_review():
    d = request.get_json(silent=True) or {}
    oid = int(d.get("order_id") or 0)
    o = query("SELECT * FROM orders WHERE id=%s", (oid,), one=True)
    if not o:
        return err("订单不存在")
    if o["buyer_id"] != g.user["id"]:
        return err("只有买家可以评价", 403)
    if query("SELECT id FROM reviews WHERE order_id=%s", (oid,), one=True):
        return err("该订单已评价")
    rating = min(5, max(1, int(d.get("rating") or 5)))
    execute(
        """INSERT INTO reviews (order_id,product_id,reviewer_id,target_id,rating,content)
           VALUES (%s,%s,%s,%s,%s,%s)""",
        (oid, o["product_id"], g.user["id"], o["seller_id"], rating, d.get("content", "")),
    )
    execute("UPDATE users SET credit=LEAST(credit+1,150) WHERE id=%s", (o["seller_id"],))
    invalidate_user_cache(o["seller_id"])
    return ok(msg="评价成功")


@bp.route("/users/<int:uid>/reviews")
def user_reviews(uid):
    rows = query(
        """SELECT r.*, u.nickname, u.avatar, p.title product_title FROM reviews r
           LEFT JOIN users u ON u.id=r.reviewer_id
           LEFT JOIN products p ON p.id=r.product_id
           WHERE r.target_id=%s ORDER BY r.created_at DESC LIMIT 30""", (uid,),
    )
    return ok(rows)


# ---------------- 内部：SocketIO 推送（延迟导入避免循环） ----------------
def _push_notify(uid, title, content):
    try:
        from app import socketio, ONLINE
        sid = ONLINE.get(int(uid))
        if sid:
            socketio.emit("notification", {"title": title, "content": content}, to=sid)
    except Exception:
        pass
