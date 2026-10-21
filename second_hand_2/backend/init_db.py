# -*- coding: utf-8 -*-
"""建库建表 + 丰富的演示种子数据"""
import random
import time
import json

import pymysql

from config import MYSQL
import db
from utils import hash_password

random.seed(20260928)

CATEGORIES = [
    ("数码电子", "📱", 1), ("服饰鞋包", "👕", 2), ("图书教材", "📚", 3),
    ("家居家电", "🛋️", 4), ("运动户外", "⚽", 5), ("美妆护肤", "💄", 6),
    ("母婴玩具", "🧸", 7), ("乐器文娱", "🎸", 8), ("代步出行", "🚗", 9),
    ("其他闲置", "🎁", 10),
]

CONDITIONS = ["全新", "几乎全新", "轻微使用", "明显使用"]

PRODUCT_POOL = {
    "数码电子": [("iPhone 14 Pro 256G 深空黑", 5200, 7999, "📱"),
             ("MacBook Air M2 8+256", 6100, 9499, "💻"),
             ("AirPods Pro 2 代", 1050, 1899, "🎧"),
             ("iPad Air 5 64G", 3100, 4399, "📱"),
             ("索尼 WH-1000XM5 降噪耳机", 1650, 2899, "🎧"),
             ("机械键盘 客制化 68键", 320, 599, "⌨️"),
             ("罗技 MX Master 3S", 480, 799, "🖱️"),
             ("Apple Watch S8 45mm", 1850, 3199, "⌚")],
    "服饰鞋包": [("北面冲锋衣 男 L 码", 680, 1299, "🧥"),
             ("AJ1 中帮 42码 九成新", 750, 1299, "👟"),
             ("Lululemon 瑜伽裤 S", 420, 750, "👖"),
             ("真皮单肩包 复古棕", 560, 1580, "👜"),
             ("优衣库 U 系列卫衣 M", 120, 249, "👕"),
             ("骆驼户外登山鞋 41", 260, 499, "🥾")],
    "图书教材": [("考研数学全套 张宇", 90, 260, "📘"),
             ("《人类简史》精装", 35, 68, "📖"),
             ("C++ Primer 第5版", 55, 128, "📗"),
             ("雅思真题 4-18 全套", 110, 320, "📚"),
             ("《百年孤独》正版", 25, 55, "📕")],
    "家居家电": [("戴森 V10 吸尘器", 1250, 2899, "🧹"),
             ("小米空气净化器 4", 420, 799, "🌬️"),
             ("北欧实木书桌 1.2m", 380, 899, "🪑"),
             ("九阳破壁机 静音款", 260, 599, "🥤"),
             ("羊毛地毯 2x3m", 300, 780, "🧶")],
    "运动户外": [("捷安特 ATX 山地车", 980, 2199, "🚲"),
             ("迪卡侬帐篷 3-4人", 260, 599, "⛺"),
             ("哑铃套装 20kg 可调", 180, 399, "🏋️"),
             ("尤尼克斯羽毛球拍", 420, 899, "🏸"),
             ("安德玛篮球鞋 43", 340, 699, "🏀")],
    "美妆护肤": [("兰蔻小黑瓶 50ml", 620, 1080, "🧴"),
             ("雅诗兰黛小棕瓶 100ml", 780, 1380, "💧"),
             ("戴森吹风机 HD08", 1900, 2999, "💨"),
             ("SK-II 神仙水 230ml", 980, 1740, "✨")],
    "母婴玩具": [("爱他美奶粉 3段 800g", 210, 328, "🍼"),
             ("乐高城市系列 60380", 480, 899, "🧱"),
             ("好孩子婴儿推车", 560, 1299, "👶"),
             ("费雪益智积木", 90, 199, "🧸")],
    "乐器文娱": [("雅马哈民谣吉他 F310", 580, 1080, "🎸"),
             ("罗兰电钢琴 FP-30X", 2900, 4600, "🎹"),
             ("卡西欧电子琴 61键", 460, 899, "🎼"),
             ("尤克里里 23寸", 180, 399, "🪕")],
    "代步出行": [("九号电动车 C40", 2100, 3699, "🛵"),
             ("电动滑板车 小米", 780, 1699, "🛴"),
             ("汽车车顶行李架", 320, 799, "🚙")],
    "其他闲置": [("盲盒手办 整盒端", 260, 599, "🎎"),
             ("露营折叠椅 2把", 120, 299, "🪑"),
             ("拍立得 mini11", 380, 649, "📷")],
}

USERS = [
    ("admin", "admin123", "超级管理员", "admin", 100, 99999.00, "平台官方"),
    ("alice", "123456", "爱丽丝的小铺", "user", 98, 3200.00, "上海 · 浦东"),
    ("bob", "123456", "Bob 闲置", "user", 92, 1580.00, "北京 · 海淀"),
    ("carol", "123456", "Carol 严选", "user", 96, 8600.00, "广州 · 天河"),
    ("david", "123456", "大卫数码", "user", 89, 560.00, "深圳 · 南山"),
    ("emma", "123456", "Emma 衣柜", "user", 95, 2300.00, "杭州 · 西湖"),
    ("frank", "123456", "Frank 户外", "user", 87, 900.00, "成都 · 武侯"),
]

BANNERS = [
    ("以物会友 · 让闲置流动起来", "🛍️", "linear-gradient(135deg,#6366f1,#ec4899)"),
    ("限时竞拍 · 手慢无", "⚡", "linear-gradient(135deg,#f59e0b,#ef4444)"),
    ("官方验货 · 假一赔三", "🛡️", "linear-gradient(135deg,#10b981,#06b6d4)"),
    ("学生专区 · 骨折价好物", "🎓", "linear-gradient(135deg,#8b5cf6,#3b82f6)"),
]

REVIEW_TEXTS = [
    "卖家发货很快，东西和描述一致，好评！", "成色比想象中还好，包装仔细，值得信赖。",
    "价格实惠，沟通很顺畅，下次还会来。", "实物有点小瑕疵，但卖家提前说明了，可以接受。",
    "非常满意的一次交易，物超所值！", "物流稍慢，商品本身没问题。",
]


def ensure_database():
    conn = pymysql.connect(
        host=MYSQL["host"], port=MYSQL["port"], user=MYSQL["user"],
        password=MYSQL["password"], charset=MYSQL["charset"], autocommit=True,
    )
    with conn.cursor() as cur:
        cur.execute(
            f"CREATE DATABASE IF NOT EXISTS `{MYSQL['database']}` "
            f"DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
        )
    conn.close()


DDL = [
    """CREATE TABLE IF NOT EXISTS users (
        user_id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        nickname VARCHAR(50) NOT NULL DEFAULT '',
        avatar VARCHAR(500) DEFAULT '',
        bio VARCHAR(255) DEFAULT '',
        phone VARCHAR(30) DEFAULT '',
        email VARCHAR(100) DEFAULT '',
        location VARCHAR(100) DEFAULT '',
        role ENUM('user','admin') NOT NULL DEFAULT 'user',
        credit_score INT NOT NULL DEFAULT 100,
        balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        status TINYINT NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_login DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(50) NOT NULL,
        icon VARCHAR(20) DEFAULT '',
        sort_order INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS products (
        id INT AUTO_INCREMENT PRIMARY KEY,
        seller_id INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        price DECIMAL(12,2) NOT NULL,
        original_price DECIMAL(12,2) DEFAULT 0,
        category_id INT DEFAULT 0,
        item_condition VARCHAR(20) DEFAULT '几乎全新',
        tags VARCHAR(255) DEFAULT '',
        images TEXT,
        stock INT NOT NULL DEFAULT 1,
        location VARCHAR(100) DEFAULT '',
        status ENUM('on_sale','sold','removed') NOT NULL DEFAULT 'on_sale',
        views INT NOT NULL DEFAULT 0,
        likes INT NOT NULL DEFAULT 0,
        is_featured TINYINT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_seller (seller_id), KEY idx_cat (category_id), KEY idx_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS favorites (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL, product_id INT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_fav (user_id, product_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS carts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL, product_id INT NOT NULL,
        quantity INT NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_cart (user_id, product_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_no VARCHAR(40) NOT NULL UNIQUE,
        buyer_id INT NOT NULL, seller_id INT NOT NULL, product_id INT NOT NULL,
        title VARCHAR(200) DEFAULT '', image VARCHAR(500) DEFAULT '',
        quantity INT NOT NULL DEFAULT 1,
        unit_price DECIMAL(12,2) NOT NULL,
        total_amount DECIMAL(12,2) NOT NULL,
        status ENUM('pending','paid','shipped','received','completed','cancelled','refunded')
            NOT NULL DEFAULT 'pending',
        address VARCHAR(255) DEFAULT '', remark VARCHAR(255) DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        paid_at DATETIME NULL, shipped_at DATETIME NULL, finished_at DATETIME NULL,
        KEY idx_buyer (buyer_id), KEY idx_seller (seller_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS reviews (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL, product_id INT NOT NULL,
        reviewer_id INT NOT NULL, reviewee_id INT NOT NULL,
        rating TINYINT NOT NULL DEFAULT 5, content VARCHAR(500) DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_reviewee (reviewee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL, type VARCHAR(30) DEFAULT 'system',
        title VARCHAR(120) DEFAULT '', content VARCHAR(500) DEFAULT '',
        is_read TINYINT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_user (user_id, is_read)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS conversations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_a INT NOT NULL, user_b INT NOT NULL,
        last_message VARCHAR(500) DEFAULT '', last_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_pair (user_a, user_b)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS messages (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        conv_id INT NOT NULL, from_user INT NOT NULL, to_user INT NOT NULL,
        content VARCHAR(1000) NOT NULL, is_read TINYINT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_conv (conv_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS follows (
        id INT AUTO_INCREMENT PRIMARY KEY,
        follower_id INT NOT NULL, followee_id INT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_follow (follower_id, followee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS browse_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL, product_id INT NOT NULL,
        viewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_hist (user_id, product_id),
        KEY idx_user (user_id, viewed_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS auctions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        product_id INT NOT NULL, seller_id INT NOT NULL,
        start_price DECIMAL(12,2) NOT NULL, current_price DECIMAL(12,2) NOT NULL,
        current_bidder INT DEFAULT 0, bid_count INT NOT NULL DEFAULT 0,
        end_time DATETIME NOT NULL,
        status ENUM('running','ended','cancelled') NOT NULL DEFAULT 'running',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS bids (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        auction_id INT NOT NULL, user_id INT NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_auc (auction_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS flash_sales (
        id INT AUTO_INCREMENT PRIMARY KEY,
        product_id INT NOT NULL, flash_price DECIMAL(12,2) NOT NULL,
        stock INT NOT NULL DEFAULT 10, sold INT NOT NULL DEFAULT 0,
        start_time DATETIME NOT NULL, end_time DATETIME NOT NULL,
        status TINYINT NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS wallet_transactions (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL, amount DECIMAL(12,2) NOT NULL,
        type VARCHAR(30) NOT NULL, balance_after DECIMAL(12,2) NOT NULL,
        remark VARCHAR(255) DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS banners (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(120) NOT NULL, icon VARCHAR(20) DEFAULT '',
        bg VARCHAR(200) DEFAULT '', sort_order INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS audit_logs (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        user_id INT DEFAULT 0, action VARCHAR(60) DEFAULT '',
        detail VARCHAR(500) DEFAULT '', ip VARCHAR(60) DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
]


def create_tables():
    for ddl in DDL:
        db.execute(ddl)


def img(seed, emoji, text=""):
    from urllib.parse import quote
    return f"/api/img/{seed}.svg?e={quote(emoji)}&t={quote(text)}"


def seed():
    row = db.query_one("SELECT COUNT(*) AS c FROM users")
    if row and row["c"] > 0:
        return False

    # 分类
    for name, icon, order in CATEGORIES:
        db.insert("INSERT INTO categories (name, icon, sort_order) VALUES (%s,%s,%s)",
                  (name, icon, order))
    cats = db.query("SELECT * FROM categories ORDER BY sort_order")
    cat_map = {c["name"]: c["id"] for c in cats}

    # 用户
    user_ids = {}
    for uname, pwd, nick, role, credit, bal, loc in USERS:
        uid = db.insert(
            "INSERT INTO users (username, password_hash, nickname, avatar, role, credit_score, balance, location, bio) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            (uname, hash_password(pwd), nick, img(f"u{uname}", "🙂", nick), role, credit, bal, loc,
             f"你好，我是{nick}，欢迎来逛我的闲置小铺～"),
        )
        user_ids[uname] = uid
    normal_users = [u for u in USERS if u[3] == "user"]

    # 商品
    products = []
    for cat_name, items in PRODUCT_POOL.items():
        for idx, (title, lo, hi, emoji) in enumerate(items):
            price = round(random.uniform(lo, hi), 2)
            original = round(price * random.uniform(1.6, 2.6), 2)
            seller = random.choice(normal_users)
            sid = user_ids[seller[0]]
            cond = random.choice(CONDITIONS[:3]) if idx % 3 else CONDITIONS[0]
            n_imgs = random.randint(2, 4)
            images = [img(f"p{cat_map[cat_name]}-{idx}-{k}", emoji, title) for k in range(n_imgs)]
            tags = random.sample(["包邮", "可小刀", "支持验货", "当面交易", "急出", "全新未拆", "学生优选"],
                                 k=random.randint(1, 3))
            status = "on_sale"
            if random.random() < 0.08:
                status = "sold"
            pid = db.insert(
                "INSERT INTO products (seller_id,title,description,price,original_price,category_id,"
                "item_condition,tags,images,stock,location,status,views,likes,is_featured,created_at) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (sid, title,
                 f"【{cond}】{title}。个人自用，功能一切正常，无拆修无暗病。"
                 f"描述如实，支持当面验货，非诚勿扰。\n品牌型号：{title}\n成色：{cond}\n"
                 f"交易方式：同城自提 / 快递包邮均可。",
                 price, original, cat_map[cat_name], cond, ",".join(tags),
                 json.dumps(images, ensure_ascii=False), random.randint(1, 3),
                 seller[6], status, random.randint(20, 3000), random.randint(0, 400),
                 1 if random.random() < 0.25 else 0,
                 time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() - random.randint(0, 30) * 86400))),
            )
            products.append((pid, sid, title, price, status, cat_name, emoji))

    on_sale = [p for p in products if p[4] == "on_sale"]

    # 收藏 / 购物车 / 足迹
    for uname in ["alice", "bob", "carol", "emma"]:
        uid = user_ids[uname]
        for p in random.sample(on_sale, k=random.randint(4, 9)):
            try:
                db.insert("INSERT INTO favorites (user_id, product_id) VALUES (%s,%s)", (uid, p[0]))
            except Exception:
                pass
        for p in random.sample(on_sale, k=random.randint(1, 4)):
            try:
                db.insert("INSERT INTO carts (user_id, product_id, quantity) VALUES (%s,%s,%s)", (uid, p[0], 1))
            except Exception:
                pass
        for p in random.sample(on_sale, k=random.randint(5, 12)):
            try:
                db.insert("INSERT INTO browse_history (user_id, product_id) VALUES (%s,%s)", (uid, p[0]))
            except Exception:
                pass

    # 关注关系
    for uname in ["bob", "carol", "david"]:
        db.insert("INSERT IGNORE INTO follows (follower_id, followee_id) VALUES (%s,%s)",
                  (user_ids["alice"], user_ids[uname]))

    # 订单 + 评价
    statuses = ["completed", "completed", "completed", "shipped", "paid", "pending", "refunded"]
    for i in range(24):
        p = random.choice(products)
        buyer_name = random.choice([u[0] for u in normal_users if user_ids[u[0]] != p[1]])
        buyer_id = user_ids[buyer_name]
        st = random.choice(statuses)
        created = time.time() - random.randint(0, 29) * 86400
        db.insert(
            "INSERT INTO orders (order_no,buyer_id,seller_id,product_id,title,image,quantity,unit_price,"
            "total_amount,status,address,created_at,paid_at,shipped_at,finished_at) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            (f"SH{int(created)}{i:04d}", buyer_id, p[1], p[0], p[2],
             img(f"o{p[0]}", p[6], p[2]), 1, p[3], p[3], st,
             f"{random.choice(['上海','北京','广州','深圳'])}市某区某某路{random.randint(1,200)}号",
             time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(created)),
             time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(created + 3600)) if st not in ("pending", "cancelled") else None,
             time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(created + 7200)) if st in ("shipped", "completed") else None,
             time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(created + 10800)) if st == "completed" else None),
        )
        if st == "completed":
            last_order = db.query_one("SELECT id FROM orders ORDER BY id DESC LIMIT 1")
            db.insert(
                "INSERT INTO reviews (order_id,product_id,reviewer_id,reviewee_id,rating,content,created_at) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s)",
                (last_order["id"], p[0], buyer_id, p[1], random.choice([4, 5, 5, 5, 3]),
                 random.choice(REVIEW_TEXTS),
                 time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(created + 12000))),
            )

    # 通知
    for uname in ["alice", "bob", "carol"]:
        uid = user_ids[uname]
        for t, title, content in [
            ("system", "欢迎加入二手集市 🎉", "完善个人资料可获得信用分加成，快去逛逛吧！"),
            ("order", "订单状态更新", "你有一笔订单已发货，请注意查收。"),
            ("promo", "限时秒杀开抢", "数码专场 8 折起，手慢无！"),
        ]:
            db.insert("INSERT INTO notifications (user_id,type,title,content,is_read) VALUES (%s,%s,%s,%s,%s)",
                      (uid, t, title, content, 0))

    # 私信会话
    conv_seed = [
        ("alice", "bob", "在吗？这个还在吗？", "在的，亲～"),
        ("carol", "alice", "能便宜点吗？", "可以小刀，你出个价～"),
        ("emma", "carol", "明天能发货吗？", "可以的，今天下单明早就发。"),
    ]
    for a, b, m1, m2 in conv_seed:
        ua, ub = sorted([user_ids[a], user_ids[b]])
        cid = db.insert("INSERT INTO conversations (user_a,user_b,last_message,last_time) VALUES (%s,%s,%s,NOW())",
                        (ua, ub, m2))
        db.insert("INSERT INTO messages (conv_id,from_user,to_user,content,is_read,created_at) "
                  "VALUES (%s,%s,%s,%s,1,DATE_SUB(NOW(), INTERVAL 10 MINUTE))",
                  (cid, ua, ub, m1))
        db.insert("INSERT INTO messages (conv_id,from_user,to_user,content,is_read,created_at) "
                  "VALUES (%s,%s,%s,%s,0,NOW())",
                  (cid, ub, ua, m2))

    # 竞拍
    for i in range(4):
        p = random.choice(on_sale)
        start = round(p[3] * 0.5, 2)
        cur = round(start * random.uniform(1.05, 1.5), 2)
        end = time.strftime("%Y-%m-%d %H:%M:%S",
                            time.localtime(time.time() + random.randint(2, 72) * 3600))
        aid = db.insert(
            "INSERT INTO auctions (product_id,seller_id,start_price,current_price,current_bidder,bid_count,end_time) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s)",
            (p[0], p[1], start, cur, user_ids[random.choice(["bob", "carol", "emma"])], random.randint(1, 12), end),
        )
        for k in range(random.randint(1, 5)):
            db.insert("INSERT INTO bids (auction_id,user_id,amount,created_at) VALUES (%s,%s,%s,"
                      "DATE_SUB(NOW(), INTERVAL %s MINUTE))",
                      (aid, user_ids[random.choice(["bob", "carol", "emma", "david"])],
                       round(start * (1 + 0.05 * (k + 1)), 2), (5 - k) * 7))

    # 秒杀
    for p in random.sample(on_sale, k=6):
        db.insert(
            "INSERT INTO flash_sales (product_id,flash_price,stock,sold,start_time,end_time) "
            "VALUES (%s,%s,%s,%s,DATE_SUB(NOW(), INTERVAL 1 HOUR),DATE_ADD(NOW(), INTERVAL 24 HOUR))",
            (p[0], round(p[3] * 0.7, 2), random.randint(5, 20), random.randint(0, 5)),
        )

    # Banners
    for i, (title, icon, bg) in enumerate(BANNERS):
        db.insert("INSERT INTO banners (title,icon,bg,sort_order) VALUES (%s,%s,%s,%s)",
                  (title, icon, bg, i))

    return True


def init_all():
    ensure_database()
    db.init_pool()
    create_tables()
    created = seed()
    db.init_redis()
    # 预热点赞排行
    try:
        for p in db.query("SELECT id, likes FROM products ORDER BY likes DESC LIMIT 50"):
            db.redis_client.zadd("hot:products", {str(p["id"]): p["likes"]})
    except Exception:
        pass
    return created


if __name__ == "__main__":
    created = init_all()
    print("数据库初始化完成:", "已写入种子数据" if created else "已存在数据，跳过种子")
