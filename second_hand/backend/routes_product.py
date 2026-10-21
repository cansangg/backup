# -*- coding: utf-8 -*-
"""商品 / 分类 / 收藏 路由"""
import json
from flask import Blueprint, request, g

from db import query, execute, get_redis, cache_get, cache_set, cache_del_prefix
from utils import login_required, current_user, ok, err

bp = Blueprint("product", __name__, url_prefix="/api")


def _product_row(p):
    if p.get("images"):
        p["images"] = [x for x in p["images"].split(",") if x]
    else:
        p["images"] = []
    if p.get("tags"):
        p["tags"] = [x for x in p["tags"].split(",") if x]
    else:
        p["tags"] = []
    p["price"] = float(p["price"])
    p["original_price"] = float(p.get("original_price") or 0)
    return p


@bp.route("/categories")
def categories():
    cached = cache_get("categories:all")
    if cached:
        return ok(json.loads(cached))
    rows = query("SELECT * FROM categories ORDER BY sort")
    cache_set("categories:all", json.dumps(rows, ensure_ascii=False, default=str), 3600)
    return ok(rows)


@bp.route("/products")
def list_products():
    page = max(1, int(request.args.get("page", 1)))
    size = min(60, max(1, int(request.args.get("size", 12))))
    kw = (request.args.get("kw") or "").strip()
    cat = request.args.get("category")
    sort = request.args.get("sort", "new")
    cond = request.args.get("condition")
    minp = request.args.get("min_price")
    maxp = request.args.get("max_price")
    featured = request.args.get("featured")

    where = ["p.status='on_sale'"]
    args = []
    if kw:
        where.append("(p.title LIKE %s OR p.description LIKE %s OR p.tags LIKE %s)")
        args += [f"%{kw}%"] * 3
    if cat:
        where.append("p.category_id=%s")
        args.append(int(cat))
    if cond:
        where.append("p.`condition`=%s")
        args.append(cond)
    if minp:
        where.append("p.price>=%s")
        args.append(float(minp))
    if maxp:
        where.append("p.price<=%s")
        args.append(float(maxp))
    if featured == "1":
        where.append("p.is_featured=1")

    order = {
        "new": "p.created_at DESC",
        "price_asc": "p.price ASC",
        "price_desc": "p.price DESC",
        "hot": "p.views DESC",
        "like": "p.likes DESC",
    }.get(sort, "p.created_at DESC")

    wsql = " AND ".join(where)
    total = query(f"SELECT COUNT(*) c FROM products p WHERE {wsql}", args, one=True)["c"]
    rows = query(
        f"""SELECT p.*, u.nickname seller_name, u.avatar seller_avatar,
                   c.name category_name, c.icon category_icon
            FROM products p
            LEFT JOIN users u ON u.id=p.seller_id
            LEFT JOIN categories c ON c.id=p.category_id
            WHERE {wsql} ORDER BY {order} LIMIT %s OFFSET %s""",
        args + [size, (page - 1) * size],
    )
    for r in rows:
        _product_row(r)
    return ok({"list": rows, "total": total, "page": page, "size": size,
               "pages": (total + size - 1) // size})


@bp.route("/products/<int:pid>")
def product_detail(pid):
    p = query(
        """SELECT p.*, u.nickname seller_name, u.avatar seller_avatar, u.credit seller_credit,
                  u.created_at seller_since, c.name category_name, c.icon category_icon
           FROM products p LEFT JOIN users u ON u.id=p.seller_id
           LEFT JOIN categories c ON c.id=p.category_id WHERE p.id=%s""",
        (pid,), one=True,
    )
    if not p:
        return err("商品不存在", 404)
    _product_row(p)
    execute("UPDATE products SET views=views+1 WHERE id=%s", (pid,))
    p["views"] += 1

    u = current_user()
    if u:
        execute("INSERT INTO view_history (user_id,product_id) VALUES (%s,%s)", (u["id"], pid))
        fav = query("SELECT id FROM favorites WHERE user_id=%s AND product_id=%s", (u["id"], pid), one=True)
        p["is_favorite"] = bool(fav)
    else:
        p["is_favorite"] = False

    similar = query(
        """SELECT p.*, u.nickname seller_name FROM products p LEFT JOIN users u ON u.id=p.seller_id
           WHERE p.category_id=%s AND p.id<>%s AND p.status='on_sale' ORDER BY RAND() LIMIT 4""",
        (p["category_id"], pid),
    )
    for s in similar:
        _product_row(s)
    p["similar"] = similar

    reviews = query(
        """SELECT r.*, u.nickname, u.avatar FROM reviews r LEFT JOIN users u ON u.id=r.reviewer_id
           WHERE r.product_id=%s ORDER BY r.created_at DESC LIMIT 10""", (pid,),
    )
    p["reviews"] = reviews
    return ok(p)


@bp.route("/products", methods=["POST"])
@login_required
def create_product():
    d = request.get_json(silent=True) or {}
    title = (d.get("title") or "").strip()
    if not title:
        return err("标题不能为空")
    try:
        price = float(d.get("price") or 0)
    except Exception:
        return err("价格格式错误")
    if price <= 0:
        return err("价格必须大于 0")
    images = d.get("images") or []
    if isinstance(images, list):
        images = ",".join(images)
    tags = d.get("tags") or []
    if isinstance(tags, list):
        tags = ",".join(tags)
    cover = d.get("cover") or (images.split(",")[0] if images else
                               "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800")
    pid = execute(
        """INSERT INTO products (seller_id,category_id,title,description,price,original_price,
           `condition`,images,cover,location,tags,stock)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (g.user["id"], int(d.get("category_id") or 10), title, d.get("description", ""),
         price, float(d.get("original_price") or 0), d.get("condition", "九成新"),
         images, cover, d.get("location", ""), tags, int(d.get("stock") or 1)),
    )
    cache_del_prefix("products:")
    return ok({"id": pid}, "发布成功")


@bp.route("/products/<int:pid>", methods=["PUT"])
@login_required
def update_product(pid):
    p = query("SELECT * FROM products WHERE id=%s", (pid,), one=True)
    if not p:
        return err("商品不存在", 404)
    if p["seller_id"] != g.user["id"] and g.user["role"] != "admin":
        return err("无权修改", 403)
    d = request.get_json(silent=True) or {}
    fields, args = [], []
    for k in ["title", "description", "location", "status"]:
        if k in d:
            fields.append(f"{k}=%s")
            args.append(d[k])
    if "condition" in d:
        fields.append("`condition`=%s")
        args.append(d["condition"])
    for k in ["price", "original_price"]:
        if k in d:
            fields.append(f"{k}=%s")
            args.append(float(d[k]))
    if "category_id" in d:
        fields.append("category_id=%s")
        args.append(int(d["category_id"]))
    if "images" in d:
        imgs = d["images"]
        if isinstance(imgs, list):
            imgs = ",".join(imgs)
        fields.append("images=%s")
        args.append(imgs)
    if not fields:
        return err("没有可更新的字段")
    args.append(pid)
    execute(f"UPDATE products SET {','.join(fields)} WHERE id=%s", args)
    return ok(msg="更新成功")


@bp.route("/products/<int:pid>", methods=["DELETE"])
@login_required
def delete_product(pid):
    p = query("SELECT * FROM products WHERE id=%s", (pid,), one=True)
    if not p:
        return err("商品不存在", 404)
    if p["seller_id"] != g.user["id"] and g.user["role"] != "admin":
        return err("无权删除", 403)
    execute("DELETE FROM products WHERE id=%s", (pid,))
    return ok(msg="已删除")


@bp.route("/products/<int:pid>/like", methods=["POST"])
@login_required
def like_product(pid):
    r = get_redis()
    key = f"like:{pid}"
    try:
        if r.sismember(key, g.user["id"]):
            r.srem(key, g.user["id"])
            execute("UPDATE products SET likes=GREATEST(likes-1,0) WHERE id=%s", (pid,))
            liked = False
        else:
            r.sadd(key, g.user["id"])
            execute("UPDATE products SET likes=likes+1 WHERE id=%s", (pid,))
            liked = True
        likes = query("SELECT likes FROM products WHERE id=%s", (pid,), one=True)["likes"]
    except Exception:
        execute("UPDATE products SET likes=likes+1 WHERE id=%s", (pid,))
        liked = True
        likes = query("SELECT likes FROM products WHERE id=%s", (pid,), one=True)["likes"]
    return ok({"liked": liked, "likes": likes})


@bp.route("/products/mine")
@login_required
def my_products():
    rows = query(
        """SELECT p.*, c.name category_name, c.icon category_icon FROM products p
           LEFT JOIN categories c ON c.id=p.category_id WHERE p.seller_id=%s
           ORDER BY p.created_at DESC""", (g.user["id"],),
    )
    for r in rows:
        _product_row(r)
    return ok(rows)


# ---------------- 收藏 ----------------
@bp.route("/favorites")
@login_required
def list_favorites():
    rows = query(
        """SELECT p.*, u.nickname seller_name, c.name category_name, c.icon category_icon
           FROM favorites f JOIN products p ON p.id=f.product_id
           LEFT JOIN users u ON u.id=p.seller_id
           LEFT JOIN categories c ON c.id=p.category_id
           WHERE f.user_id=%s ORDER BY f.created_at DESC""", (g.user["id"],),
    )
    for r in rows:
        _product_row(r)
    return ok(rows)


@bp.route("/favorites/<int:pid>", methods=["POST"])
@login_required
def toggle_favorite(pid):
    ex = query("SELECT id FROM favorites WHERE user_id=%s AND product_id=%s", (g.user["id"], pid), one=True)
    if ex:
        execute("DELETE FROM favorites WHERE id=%s", (ex["id"],))
        return ok({"favorited": False}, "已取消收藏")
    execute("INSERT INTO favorites (user_id,product_id) VALUES (%s,%s)", (g.user["id"], pid))
    return ok({"favorited": True}, "收藏成功")
