# -*- coding: utf-8 -*-
"""商品：列表 / 详情 / 发布 / 编辑 / 删除 / 热门 / 推荐 / 点赞 / 图片占位"""
import hashlib
import math
import json
import time

from flask import Blueprint, request, g, Response

import db
import utils
from utils import ok, fail, login_required, optional_user, parse_images

bp = Blueprint("product", __name__, url_prefix="/api")

SORTS = {
    "new": "p.created_at DESC",
    "price_asc": "p.price ASC",
    "price_desc": "p.price DESC",
    "hot": "p.views DESC, p.likes DESC",
    "likes": "p.likes DESC",
}


def serialize(p, with_seller=True):
    p = dict(p)
    p["price"] = float(p["price"])
    p["original_price"] = float(p.get("original_price") or 0)
    p["images"] = parse_images(p.get("images"))
    p["tags"] = [t for t in (p.get("tags") or "").split(",") if t]
    return p


def _build_filters(args):
    where = ["p.status=%s"]
    params = ["on_sale"]
    if args.get("seller_id"):
        where.append("p.seller_id=%s")
        params.append(args["seller_id"])
    if args.get("status") in ("on_sale", "sold", "removed"):
        where = [w for w in where if w != "p.status=%s"]
        where.append("p.status=%s")
        params = [x for x in params if x != "on_sale"]
        params.append(args["status"])
    if args.get("category"):
        where.append("p.category_id=%s")
        params.append(args["category"])
    if args.get("condition"):
        where.append("p.item_condition=%s")
        params.append(args["condition"])
    if args.get("min_price"):
        where.append("p.price>=%s")
        params.append(args["min_price"])
    if args.get("max_price"):
        where.append("p.price<=%s")
        params.append(args["max_price"])
    if args.get("keyword"):
        kw = f"%{args['keyword']}%"
        where.append("(p.title LIKE %s OR p.description LIKE %s OR p.tags LIKE %s)")
        params += [kw, kw, kw]
    return " AND ".join(where), params


@bp.get("/products")
@optional_user
def list_products():
    args = request.args
    page = max(1, int(args.get("page", 1)))
    size = min(60, max(1, int(args.get("size", 12))))
    where, params = _build_filters(args)
    order = SORTS.get(args.get("sort", "new"), SORTS["new"])

    total = db.query_one(f"SELECT COUNT(*) AS c FROM products p WHERE {where}", params)["c"]
    rows = db.query(
        f"SELECT p.*, c.name AS category_name, c.icon AS category_icon,"
        f" u.nickname AS seller_name, u.avatar AS seller_avatar, u.credit_score AS seller_credit"
        f" FROM products p LEFT JOIN categories c ON p.category_id=c.id"
        f" LEFT JOIN users u ON p.seller_id=u.user_id"
        f" WHERE {where} ORDER BY {order} LIMIT %s OFFSET %s",
        params + [size, (page - 1) * size],
    )
    uid = g.user["user_id"] if g.user else 0
    fav_ids = set()
    if uid and rows:
        ids = [r["id"] for r in rows]
        qs = ",".join(["%s"] * len(ids))
        fav_ids = {r["product_id"] for r in db.query(
            f"SELECT product_id FROM favorites WHERE user_id=%s AND product_id IN ({qs})", [uid] + ids)}

    items = []
    for r in rows:
        s = serialize(r)
        s["is_favorite"] = r["id"] in fav_ids
        items.append(s)
    return ok({"list": items, "total": total, "page": page, "size": size,
               "pages": math.ceil(total / size) if total else 0})


@bp.get("/products/hot")
def hot_products():
    ids = []
    try:
        if db.redis_client:
            ids = [int(x) for x in db.redis_client.zrevrange("hot:products", 0, 9)]
    except Exception:
        ids = []
    if not ids:
        rows = db.query("SELECT id FROM products WHERE status='on_sale' ORDER BY likes DESC, views DESC LIMIT 10")
        ids = [r["id"] for r in rows]
    if not ids:
        return ok({"list": []})
    qs = ",".join(["%s"] * len(ids))
    rows = db.query(
        f"SELECT p.*, c.icon AS category_icon, u.nickname AS seller_name, u.avatar AS seller_avatar"
        f" FROM products p LEFT JOIN categories c ON p.category_id=c.id"
        f" LEFT JOIN users u ON p.seller_id=u.user_id WHERE p.id IN ({qs})", ids)
    order = {pid: i for i, pid in enumerate(ids)}
    rows.sort(key=lambda r: order.get(r["id"], 999))
    return ok({"list": [serialize(r) for r in rows]})


@bp.get("/products/recommend")
def recommend_products():
    rows = db.query(
        "SELECT p.*, c.icon AS category_icon, u.nickname AS seller_name, u.avatar AS seller_avatar,"
        " u.credit_score AS seller_credit FROM products p"
        " LEFT JOIN categories c ON p.category_id=c.id"
        " LEFT JOIN users u ON p.seller_id=u.user_id"
        " WHERE p.status='on_sale' ORDER BY (p.is_featured*3 + p.likes) DESC, RAND() LIMIT 8")
    return ok({"list": [serialize(r) for r in rows]})


@bp.get("/products/<int:pid>")
@optional_user
def product_detail(pid):
    row = db.query_one(
        "SELECT p.*, c.name AS category_name, c.icon AS category_icon,"
        " u.nickname AS seller_name, u.avatar AS seller_avatar, u.credit_score AS seller_credit,"
        " u.location AS seller_location, u.created_at AS seller_since"
        " FROM products p LEFT JOIN categories c ON p.category_id=c.id"
        " LEFT JOIN users u ON p.seller_id=u.user_id WHERE p.id=%s", (pid,))
    if not row:
        return fail("商品不存在", code=404)
    db.execute("UPDATE products SET views=views+1 WHERE id=%s", (pid,))
    try:
        if db.redis_client:
            db.redis_client.incr(f"pv:product:{pid}")
    except Exception:
        pass
    data = serialize(row)
    data["views"] = int(data.get("views") or 0) + 1

    uid = g.user["user_id"] if g.user else 0
    data["is_favorite"] = bool(uid and db.query_one(
        "SELECT 1 FROM favorites WHERE user_id=%s AND product_id=%s", (uid, pid)))
    try:
        data["is_liked"] = bool(uid and db.redis_client and
                                db.redis_client.sismember(f"like:product:{pid}", uid))
    except Exception:
        data["is_liked"] = False

    seller_stats = db.query_one(
        "SELECT COUNT(*) AS cnt, COALESCE(AVG(rating),5) AS rating FROM products p"
        " LEFT JOIN reviews r ON r.product_id=p.id WHERE p.seller_id=%s GROUP BY p.seller_id",
        (row["seller_id"],))
    data["seller_product_count"] = db.query_one(
        "SELECT COUNT(*) AS c FROM products WHERE seller_id=%s AND status='on_sale'",
        (row["seller_id"],))["c"]
    data["seller_rating"] = round(float(seller_stats["rating"]), 1) if seller_stats else 5.0
    data["seller_followers"] = db.query_one(
        "SELECT COUNT(*) AS c FROM follows WHERE followee_id=%s", (row["seller_id"],))["c"]

    data["reviews"] = db.query(
        "SELECT r.*, u.nickname, u.avatar FROM reviews r JOIN users u ON r.reviewer_id=u.user_id"
        " WHERE r.product_id=%s ORDER BY r.id DESC LIMIT 10", (pid,))
    for r in data["reviews"]:
        r["created_at"] = str(r["created_at"])

    data["same_category"] = [serialize(r) for r in db.query(
        "SELECT p.*, c.icon AS category_icon FROM products p LEFT JOIN categories c ON p.category_id=c.id"
        " WHERE p.category_id=%s AND p.id<>%s AND p.status='on_sale' ORDER BY RAND() LIMIT 4",
        (row["category_id"], pid))]
    return ok(data)


@bp.post("/products")
@login_required
def create_product():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    if not title:
        return fail("请填写商品标题")
    try:
        price = round(float(data.get("price")), 2)
    except Exception:
        return fail("请输入正确价格")
    if price <= 0:
        return fail("价格必须大于 0")
    images = data.get("images") or []
    if not images:
        emoji = "🎁"
        cat = db.query_one("SELECT icon FROM categories WHERE id=%s", (data.get("category_id") or 0,))
        if cat:
            emoji = cat["icon"]
        images = [f"/api/img/new{int(time.time())}.svg?e={emoji}&t="]
    pid = db.insert(
        "INSERT INTO products (seller_id,title,description,price,original_price,category_id,"
        "item_condition,tags,images,stock,location,status) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'on_sale')",
        (g.user["user_id"], title, data.get("description", ""), price,
         float(data.get("original_price") or 0), int(data.get("category_id") or 0),
         data.get("item_condition", "几乎全新"), data.get("tags", ""),
         json.dumps(images, ensure_ascii=False), int(data.get("stock") or 1),
         data.get("location", "")),
    )
    db.cache_clear_prefix("products:")
    utils.audit(g.user["user_id"], "publish", title)
    return ok({"id": pid}, "发布成功")


@bp.put("/products/<int:pid>")
@login_required
def update_product(pid):
    row = db.query_one("SELECT * FROM products WHERE id=%s", (pid,))
    if not row:
        return fail("商品不存在", code=404)
    if row["seller_id"] != g.user["user_id"] and g.user["role"] != "admin":
        return fail("无权修改该商品", code=403)
    data = request.get_json(silent=True) or {}
    fields, params = [], []
    for key in ["title", "description", "item_condition", "tags", "location", "status"]:
        if key in data:
            fields.append(f"{key}=%s")
            params.append(data[key])
    if "price" in data:
        fields.append("price=%s")
        params.append(round(float(data["price"]), 2))
    if "original_price" in data:
        fields.append("original_price=%s")
        params.append(round(float(data["original_price"]), 2))
    if "category_id" in data:
        fields.append("category_id=%s")
        params.append(int(data["category_id"]))
    if "stock" in data:
        fields.append("stock=%s")
        params.append(int(data["stock"]))
    if "images" in data:
        fields.append("images=%s")
        params.append(json.dumps(data["images"], ensure_ascii=False))
    if not fields:
        return fail("没有需要更新的字段")
    params.append(pid)
    db.execute(f"UPDATE products SET {', '.join(fields)} WHERE id=%s", params)
    utils.audit(g.user["user_id"], "edit_product", str(pid))
    return ok(msg="更新成功")


@bp.delete("/products/<int:pid>")
@login_required
def delete_product(pid):
    row = db.query_one("SELECT * FROM products WHERE id=%s", (pid,))
    if not row:
        return fail("商品不存在", code=404)
    if row["seller_id"] != g.user["user_id"] and g.user["role"] != "admin":
        return fail("无权删除该商品", code=403)
    db.execute("UPDATE products SET status='removed' WHERE id=%s", (pid,))
    return ok(msg="已下架")


@bp.get("/my/products")
@login_required
def my_products():
    status = request.args.get("status", "")
    where, params = ["p.seller_id=%s"], [g.user["user_id"]]
    if status:
        where.append("p.status=%s")
        params.append(status)
    rows = db.query(
        f"SELECT p.*, c.icon AS category_icon FROM products p LEFT JOIN categories c ON p.category_id=c.id"
        f" WHERE {' AND '.join(where)} ORDER BY p.id DESC", params)
    return ok({"list": [serialize(r) for r in rows]})


@bp.post("/products/<int:pid>/like")
@login_required
def like_product(pid):
    uid = g.user["user_id"]
    liked = False
    try:
        key = f"like:product:{pid}"
        if db.redis_client.sismember(key, uid):
            db.redis_client.srem(key, uid)
        else:
            db.redis_client.sadd(key, uid)
            liked = True
        db.redis_client.zincrby("hot:products", 1 if liked else -1, str(pid))
    except Exception:
        liked = True
    delta = 1 if liked else -1
    db.execute("UPDATE products SET likes=GREATEST(likes+%s,0) WHERE id=%s", (delta, pid))
    likes = db.query_one("SELECT likes FROM products WHERE id=%s", (pid,)) or {"likes": 0}
    return ok({"liked": liked, "likes": int(likes["likes"])})


@bp.get("/categories")
def categories():
    rows = db.query("SELECT * FROM categories ORDER BY sort_order")
    for r in rows:
        r["count"] = db.query_one(
            "SELECT COUNT(*) AS c FROM products WHERE category_id=%s AND status='on_sale'", (r["id"],))["c"]
    return ok({"list": rows})


@bp.get("/search/suggest")
def suggest():
    kw = (request.args.get("q") or "").strip()
    if not kw:
        return ok({"list": []})
    rows = db.query("SELECT DISTINCT title FROM products WHERE title LIKE %s AND status='on_sale' LIMIT 8",
                    (f"%{kw}%",))
    return ok({"list": [r["title"] for r in rows]})


# ---------------- SVG 占位图生成（离线可用、绚丽渐变） ----------------
PALETTES = [
    ("#6366f1", "#ec4899"), ("#06b6d4", "#3b82f6"), ("#f59e0b", "#ef4444"),
    ("#10b981", "#06b6d4"), ("#8b5cf6", "#ec4899"), ("#f43f5e", "#8b5cf6"),
    ("#0ea5e9", "#22d3ee"), ("#84cc16", "#10b981"), ("#f97316", "#facc15"),
    ("#a855f7", "#6366f1"),
]


@bp.get("/img/<seed>.svg")
def placeholder(seed):
    emoji = request.args.get("e", "🛍️")
    text = request.args.get("t", "")[:20]
    h = int(hashlib.md5(seed.encode("utf-8")).hexdigest(), 16)
    c1, c2 = PALETTES[h % len(PALETTES)]
    ang = h % 360
    esc = (lambda s: s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
<defs>
  <linearGradient id="g" gradientTransform="rotate({ang} .5 .5)">
    <stop offset="0%" stop-color="{c1}"/><stop offset="100%" stop-color="{c2}"/>
  </linearGradient>
  <radialGradient id="r" cx="30%" cy="25%" r="80%">
    <stop offset="0%" stop-color="#ffffff" stop-opacity=".35"/>
    <stop offset="100%" stop-color="#000000" stop-opacity=".12"/>
  </radialGradient>
</defs>
<rect width="600" height="600" fill="url(#g)"/>
<rect width="600" height="600" fill="url(#r)"/>
<circle cx="470" cy="130" r="150" fill="#ffffff" opacity=".12"/>
<circle cx="120" cy="500" r="180" fill="#000000" opacity=".10"/>
<text x="300" y="330" font-size="200" text-anchor="middle" dominant-baseline="middle">{esc(emoji)}</text>
<text x="300" y="470" font-size="30" fill="#ffffff" opacity=".85" text-anchor="middle"
 font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-weight="700">{esc(text)}</text>
</svg>"""
    return Response(svg, mimetype="image/svg+xml",
                    headers={"Cache-Control": "public, max-age=86400"})
