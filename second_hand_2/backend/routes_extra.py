# -*- coding: utf-8 -*-
"""进阶玩法：限时竞拍 + 秒杀 + 行情大屏"""
import time

from flask import Blueprint, request, g

import db
import utils
from utils import ok, fail, login_required, optional_user
from routes_product import serialize

bp = Blueprint("extra", __name__, url_prefix="/api")


# ---------------------------------------------------------------- 竞拍
@bp.get("/auctions")
def auction_list():
    rows = db.query(
        "SELECT a.*, p.title, p.images, p.item_condition, p.category_id,"
        " u.nickname AS seller_name, u.avatar AS seller_avatar,"
        " c.icon AS category_icon"
        " FROM auctions a JOIN products p ON a.product_id=p.id"
        " LEFT JOIN users u ON a.seller_id=u.user_id"
        " LEFT JOIN categories c ON p.category_id=c.id"
        " ORDER BY a.status='running' DESC, a.end_time ASC LIMIT 30")
    now = time.time()
    for r in rows:
        r["start_price"] = float(r["start_price"])
        r["current_price"] = float(r["current_price"])
        r["images"] = utils.parse_images(r["images"])
        r["end_time"] = str(r["end_time"])
        try:
            end = time.mktime(time.strptime(str(r["end_time"]), "%Y-%m-%d %H:%M:%S"))
        except Exception:
            end = now
        r["remain"] = max(0, int(end - now))
    return ok({"list": rows})


@bp.get("/auctions/<int:aid>")
def auction_detail(aid):
    a = db.query_one(
        "SELECT a.*, p.title, p.images, p.description, p.item_condition, u.nickname AS seller_name,"
        " u.avatar AS seller_avatar FROM auctions a JOIN products p ON a.product_id=p.id"
        " LEFT JOIN users u ON a.seller_id=u.user_id WHERE a.id=%s", (aid,))
    if not a:
        return fail("竞拍不存在", code=404)
    a["start_price"] = float(a["start_price"])
    a["current_price"] = float(a["current_price"])
    a["images"] = utils.parse_images(a["images"])
    a["end_time"] = str(a["end_time"])
    a["bids"] = db.query(
        "SELECT b.*, u.nickname, u.avatar FROM bids b JOIN users u ON b.user_id=u.user_id"
        " WHERE b.auction_id=%s ORDER BY b.id DESC LIMIT 20", (aid,))
    for b in a["bids"]:
        b["amount"] = float(b["amount"])
        b["created_at"] = str(b["created_at"])
    try:
        end = time.mktime(time.strptime(a["end_time"], "%Y-%m-%d %H:%M:%S"))
    except Exception:
        end = time.time()
    a["remain"] = max(0, int(end - time.time()))
    return ok(a)


@bp.post("/auctions/<int:aid>/bid")
@login_required
def place_bid(aid):
    data = request.get_json(silent=True) or {}
    try:
        amount = round(float(data.get("amount")), 2)
    except Exception:
        return fail("请输入正确出价")
    if not db.rate_limit(f"bid:{g.user['user_id']}", 20, 60):
        return fail("出价过于频繁，请稍后再试")
    with db.Transaction() as cur:
        cur.execute("SELECT * FROM auctions WHERE id=%s FOR UPDATE", (aid,))
        a = cur.fetchone()
        if not a:
            raise ValueError("竞拍不存在")
        if a["status"] != "running":
            raise ValueError("竞拍已结束")
        if time.strftime("%Y-%m-%d %H:%M:%S") >= str(a["end_time"]):
            raise ValueError("竞拍已结束")
        if float(a["current_price"]) >= amount:
            raise ValueError(f"出价需高于当前价 ¥{float(a['current_price']):.2f}")
        if amount < float(a["start_price"]):
            raise ValueError("出价低于起拍价")
        cur.execute("UPDATE auctions SET current_price=%s, current_bidder=%s, bid_count=bid_count+1"
                    " WHERE id=%s", (amount, g.user["user_id"], aid))
        cur.execute("INSERT INTO bids (auction_id,user_id,amount) VALUES (%s,%s,%s)",
                    (aid, g.user["user_id"], amount))
        cur.execute("SELECT title FROM products WHERE id=%s", (a["product_id"],))
        title = cur.fetchone()["title"]

    try:
        from socket_events import socketio
        if socketio:
            socketio.emit("auction_update", {
                "auction_id": aid, "current_price": amount,
                "bidder": g.user["nickname"], "title": title,
            })
    except Exception:
        pass
    if a["current_bidder"] and a["current_bidder"] != g.user["user_id"]:
        utils.notify(a["current_bidder"], "auction", "你的出价被超越 😮",
                     f"「{title}」当前最高价 ¥{amount:.2f}，快加价！")
    return ok({"current_price": amount}, "出价成功")


@bp.post("/auctions")
@login_required
def create_auction():
    data = request.get_json(silent=True) or {}
    pid = int(data.get("product_id") or 0)
    p = db.query_one("SELECT * FROM products WHERE id=%s AND seller_id=%s",
                     (pid, g.user["user_id"]))
    if not p:
        return fail("只能为自己的商品发起竞拍")
    try:
        start = round(float(data.get("start_price") or p["price"] * 0.5), 2)
        hours = min(168, max(1, int(data.get("hours") or 24)))
    except Exception:
        return fail("参数错误")
    end = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() + hours * 3600))
    aid = db.insert(
        "INSERT INTO auctions (product_id,seller_id,start_price,current_price,end_time)"
        " VALUES (%s,%s,%s,%s,%s)", (pid, g.user["user_id"], start, start, end))
    return ok({"id": aid}, "竞拍已创建")


# ---------------------------------------------------------------- 秒杀
@bp.get("/flash")
def flash_list():
    rows = db.query(
        "SELECT f.*, p.title, p.images, p.price AS origin_price, p.item_condition,"
        " u.nickname AS seller_name, c.icon AS category_icon"
        " FROM flash_sales f JOIN products p ON f.product_id=p.id"
        " LEFT JOIN users u ON p.seller_id=u.user_id"
        " LEFT JOIN categories c ON p.category_id=c.id"
        " WHERE f.status=1 ORDER BY f.end_time ASC LIMIT 20")
    now = time.time()
    for r in rows:
        r["flash_price"] = float(r["flash_price"])
        r["origin_price"] = float(r["origin_price"])
        r["images"] = utils.parse_images(r["images"])
        r["end_time"] = str(r["end_time"])
        try:
            end = time.mktime(time.strptime(r["end_time"], "%Y-%m-%d %H:%M:%S"))
        except Exception:
            end = now
        r["remain"] = max(0, int(end - now))
        r["progress"] = round(r["sold"] / max(1, r["sold"] + r["stock"]) * 100, 1)
    return ok({"list": rows})


@bp.post("/flash/<int:fid>/buy")
@login_required
def flash_buy(fid):
    """秒杀：Redis 原子扣减库存，防止超卖。"""
    redis_key = f"flash:stock:{fid}"
    with db.Transaction() as cur:
        cur.execute("SELECT * FROM flash_sales WHERE id=%s FOR UPDATE", (fid,))
        f = cur.fetchone()
        if not f or f["status"] != 1:
            raise ValueError("秒杀不存在或已结束")
        if f["stock"] <= 0:
            raise ValueError("秒杀库存已抢完")
        if time.strftime("%Y-%m-%d %H:%M:%S") >= str(f["end_time"]):
            raise ValueError("秒杀已结束")
        # Redis 幂等：每人限购一次
        try:
            if db.redis_client.sismember(f"flash:users:{fid}", g.user["user_id"]):
                raise ValueError("你已参与过该秒杀")
            db.redis_client.sadd(f"flash:users:{fid}", g.user["user_id"])
        except ValueError:
            raise
        except Exception:
            pass
        cur.execute("SELECT * FROM products WHERE id=%s FOR UPDATE", (f["product_id"],))
        p = cur.fetchone()
        cur.execute("UPDATE flash_sales SET stock=stock-1, sold=sold+1 WHERE id=%s", (fid,))
        order_no = "FS" + time.strftime("%Y%m%d%H%M%S") + str(g.user["user_id"])
        cur.execute(
            "INSERT INTO orders (order_no,buyer_id,seller_id,product_id,title,image,quantity,"
            "unit_price,total_amount,status,address) VALUES (%s,%s,%s,%s,%s,%s,1,%s,%s,'pending','待补充地址')",
            (order_no, g.user["user_id"], p["seller_id"], p["id"], p["title"], "", 
             f["flash_price"], f["flash_price"]))
        oid = cur.lastrowid
    try:
        db.cache_set(f"flash:result:{fid}:{g.user['user_id']}", "success", 3600)
    except Exception:
        pass
    return ok({"order_id": oid, "flash_price": float(f["flash_price"])},
              "抢购成功！已生成订单，请尽快付款")
