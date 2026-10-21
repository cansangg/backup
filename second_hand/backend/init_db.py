# -*- coding: utf-8 -*-
"""数据库建表 + 种子数据"""
import pymysql
from config import MYSQL

SCHEMA = [
    # 用户
    """
    CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        nickname VARCHAR(50) DEFAULT '',
        avatar VARCHAR(255) DEFAULT '',
        email VARCHAR(120) DEFAULT '',
        phone VARCHAR(30) DEFAULT '',
        bio VARCHAR(255) DEFAULT '',
        balance DECIMAL(12,2) DEFAULT 9999.00,
        credit INT DEFAULT 100,
        role VARCHAR(20) DEFAULT 'user',
        status TINYINT DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_login DATETIME NULL,
        INDEX idx_username (username)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 分类
    """
    CREATE TABLE IF NOT EXISTS categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(50) NOT NULL UNIQUE,
        icon VARCHAR(20) DEFAULT '',
        sort INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 商品
    """
    CREATE TABLE IF NOT EXISTS products (
        id INT AUTO_INCREMENT PRIMARY KEY,
        seller_id INT NOT NULL,
        category_id INT DEFAULT 1,
        title VARCHAR(150) NOT NULL,
        description TEXT,
        price DECIMAL(12,2) NOT NULL,
        original_price DECIMAL(12,2) DEFAULT 0,
        `condition` VARCHAR(20) DEFAULT '九成新',
        images TEXT,
        cover VARCHAR(255) DEFAULT '',
        location VARCHAR(80) DEFAULT '',
        tags VARCHAR(255) DEFAULT '',
        stock INT DEFAULT 1,
        views INT DEFAULT 0,
        likes INT DEFAULT 0,
        status VARCHAR(20) DEFAULT 'on_sale',
        is_featured TINYINT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_seller (seller_id),
        INDEX idx_cat (category_id),
        INDEX idx_status (status),
        FULLTEXT KEY ft_title (title, description)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 订单
    """
    CREATE TABLE IF NOT EXISTS orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_no VARCHAR(40) NOT NULL UNIQUE,
        buyer_id INT NOT NULL,
        seller_id INT NOT NULL,
        product_id INT NOT NULL,
        quantity INT DEFAULT 1,
        amount DECIMAL(12,2) NOT NULL,
        status VARCHAR(20) DEFAULT 'pending',
        address VARCHAR(255) DEFAULT '',
        remark VARCHAR(255) DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_buyer (buyer_id),
        INDEX idx_seller (seller_id),
        INDEX idx_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 收藏
    """
    CREATE TABLE IF NOT EXISTS favorites (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        product_id INT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_user_prod (user_id, product_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 购物车
    """
    CREATE TABLE IF NOT EXISTS cart (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        product_id INT NOT NULL,
        quantity INT DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_user_prod (user_id, product_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 聊天消息
    """
    CREATE TABLE IF NOT EXISTS messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sender_id INT NOT NULL,
        receiver_id INT NOT NULL,
        product_id INT DEFAULT 0,
        content TEXT NOT NULL,
        msg_type VARCHAR(20) DEFAULT 'text',
        is_read TINYINT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_pair (sender_id, receiver_id),
        INDEX idx_receiver (receiver_id, is_read)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 通知
    """
    CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        type VARCHAR(30) DEFAULT 'system',
        title VARCHAR(120) DEFAULT '',
        content VARCHAR(500) DEFAULT '',
        link VARCHAR(255) DEFAULT '',
        is_read TINYINT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id, is_read)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 评价
    """
    CREATE TABLE IF NOT EXISTS reviews (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        product_id INT NOT NULL,
        reviewer_id INT NOT NULL,
        target_id INT NOT NULL,
        rating TINYINT DEFAULT 5,
        content VARCHAR(500) DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_product (product_id),
        INDEX idx_target (target_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    # 浏览历史
    """
    CREATE TABLE IF NOT EXISTS view_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        product_id INT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
]

CATEGORIES = [
    ("数码电子", "📱", 1),
    ("图书教材", "📚", 2),
    ("服饰鞋包", "👕", 3),
    ("运动户外", "⚽", 4),
    ("家居生活", "🛋️", 5),
    ("美妆护肤", "💄", 6),
    ("乐器文玩", "🎸", 7),
    ("游戏动漫", "🎮", 8),
    ("母婴玩具", "🧸", 9),
    ("其他闲置", "📦", 10),
]

# 种子商品 (title, desc, price, orig, cond, cat, cover, location, tags, featured)
SEED_PRODUCTS = [
    ("iPhone 15 Pro Max 256G 原色钛金属", "自用一年，无磕碰无划痕，电池健康度96%，配件齐全，支持验机。", 6899, 9999, "九成新", 1, "https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=800", "北京·朝阳", "苹果,手机,5G", 1),
    ("MacBook Pro 14 M3 16G+512G", "2024款，仅拆封使用3个月，成色极新，带原装充电器和包装盒。", 11800, 14999, "几乎全新", 1, "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800", "上海·浦东", "苹果,笔记本,M3", 1),
    ("索尼 WH-1000XM5 头戴降噪耳机", "降噪天花板，音质一流，使用不到10次，附赠收纳包。", 1580, 2899, "九成新", 1, "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800", "广州·天河", "索尼,耳机,降噪", 1),
    ("iPad Air 5 64G 深空灰", "学生党自用，屏幕无划痕，配Apple Pencil二代一起出。", 3200, 4799, "九成新", 1, "https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=800", "深圳·南山", "苹果,平板,学习", 0),
    ("《深入理解计算机系统》第三版", "CSAPP 神书，正版，无笔记无划线，几乎全新。", 68, 139, "几乎全新", 2, "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=800", "杭州·西湖", "计算机,教材,考研", 0),
    ("考研数学全套资料 张宇+李永乐", "上岸后转让，笔记详细，含真题和模拟卷，超值。", 120, 480, "八成新", 2, "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=800", "武汉·洪山", "考研,数学,资料", 0),
    ("Nike Air Force 1 白色 42码", "经典小白鞋，穿过几次，鞋底干净，无开胶。", 380, 799, "九成新", 3, "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?w=800", "成都·武侯", "耐克,球鞋,经典", 1),
    ("Levi's 501 经典直筒牛仔裤 32码", "美版正品，洗过两次，版型超正，显腿长。", 220, 599, "九成新", 3, "https://images.unsplash.com/photo-1542272604-787c3835535d?w=800", "南京·鼓楼", "李维斯,牛仔,复古", 0),
    ("迪卡侬公路自行车 RC500", "骑行不到500公里，车况良好，送头盔和车锁。", 1680, 2999, "九成新", 4, "https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=800", "西安·雁塔", "自行车,公路车,运动", 0),
    ("尤尼克斯羽毛球拍 天斧88D", "专业进攻拍，拉线26磅，手感极佳，附拍套。", 680, 1280, "九成新", 4, "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?w=800", "长沙·岳麓", "羽毛球,尤尼克斯,运动", 0),
    ("宜家北欧风实木书桌 120x60", "搬家急出，实木材质，稳固耐用，自提优惠。", 260, 699, "八成新", 5, "https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?w=800", "天津·和平", "宜家,书桌,家具", 0),
    ("小米空气净化器 4 Pro", "滤芯刚换新，净化效果好，适合卧室使用。", 480, 1099, "九成新", 5, "https://images.unsplash.com/photo-1585771724684-38269d6639fd?w=800", "重庆·渝中", "小米,净化器,家电", 0),
    ("兰蔻小黑瓶精华 100ml 全新未拆", "专柜购入，全新未拆封，有购物小票，保真。", 780, 1280, "全新", 6, "https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=800", "苏州·工业园", "兰蔻,精华,护肤", 1),
    ("雅马哈 FG830 单板民谣吉他", "入门神器，音色饱满，送琴包、变调夹、拨片。", 980, 1580, "九成新", 7, "https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=800", "青岛·市南", "吉他,雅马哈,乐器", 0),
    ("PS5 光驱版 + 手柄 + 3张游戏", "国行光驱版，成色新，游戏含战神、蜘蛛侠、GT7。", 3200, 4599, "九成新", 8, "https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=800", "郑州·金水", "索尼,PS5,游戏机", 1),
    ("Switch OLED 白色 + 塞尔达", "日版OLED，屏幕完美，含塞尔达王国之泪卡带。", 1780, 2599, "九成新", 8, "https://images.unsplash.com/photo-1578303512597-81e6cc155b3e?w=800", "合肥·蜀山", "任天堂,Switch,掌机", 0),
    ("乐高 保时捷911 创意百变组", "已拼装完成，零件齐全，含说明书和原盒。", 680, 1299, "九成新", 9, "https://images.unsplash.com/photo-1587654780291-39c9404d746b?w=800", "福州·鼓楼", "乐高,积木,收藏", 0),
    ("戴森 V12 无线吸尘器", "吸力强劲，配件齐全，电池健康，除螨神器。", 1980, 3699, "九成新", 5, "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=800", "厦门·思明", "戴森,吸尘器,家电", 1),
    ("佳能 EOS R6 微单 + 24-105镜头", "快门数不到5000，成色极新，适合人像和视频。", 12800, 18999, "九成新", 1, "https://images.unsplash.com/photo-1502920917128-1aa500764cbd?w=800", "昆明·五华", "佳能,微单,摄影", 1),
    ("Kindle Paperwhite 5 8G 墨水屏", "看书神器，护眼墨水屏，含原装保护套。", 480, 998, "九成新", 1, "https://images.unsplash.com/photo-1592434134753-a70baf7979d5?w=800", "济南·历下", "Kindle,电纸书,阅读", 0),
    ("始祖鸟冲锋衣 Beta LT 男款 M", "户外硬壳，防水透气，穿过两次，几乎全新。", 3200, 5200, "几乎全新", 4, "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=800", "哈尔滨·南岗", "始祖鸟,冲锋衣,户外", 1),
    ("大疆 Mini 4 Pro 无人机 带屏遥控", "航拍利器，飞行次数少，无炸机，配件齐全。", 5280, 6988, "九成新", 1, "https://images.unsplash.com/photo-1473968512647-3e447244af8f?w=800", "沈阳·和平", "大疆,无人机,航拍", 1),
    ("罗技 MX Master 3S 无线鼠标", "办公神器，静音微动，手感一流，含接收器。", 480, 799, "九成新", 1, "https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=800", "无锡·梁溪", "罗技,鼠标,办公", 0),
    ("《三体》全集 三册 精装版", "刘慈欣科幻巨著，精装收藏版，无翻阅痕迹。", 88, 168, "几乎全新", 2, "https://images.unsplash.com/photo-1512820790803-83ca734da794?w=800", "南昌·东湖", "三体,科幻,小说", 0),
]


def init_db():
    conn = pymysql.connect(
        host=MYSQL["host"], port=MYSQL["port"], user=MYSQL["user"],
        password=MYSQL["password"], charset=MYSQL["charset"], autocommit=True,
    )
    cur = conn.cursor()
    cur.execute(
        f"CREATE DATABASE IF NOT EXISTS `{MYSQL['database']}` "
        f"DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
    )
    cur.execute(f"USE `{MYSQL['database']}`")
    for stmt in SCHEMA:
        cur.execute(stmt)
    print("[init_db] 表结构创建完成")

    # 分类
    cur.execute("SELECT COUNT(*) FROM categories")
    if cur.fetchone()[0] == 0:
        cur.executemany("INSERT INTO categories (name, icon, sort) VALUES (%s,%s,%s)", CATEGORIES)
        print("[init_db] 分类种子数据写入完成")

    # 用户
    cur.execute("SELECT COUNT(*) FROM users")
    if cur.fetchone()[0] == 0:
        import bcrypt
        def h(p):
            return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()
        users = [
            ("admin", h("admin123"), "超级管理员", "admin@sh.com", "13800000000", "平台官方账号", "admin", 999999),
            ("alice", h("123456"), "爱丽丝", "alice@sh.com", "13800000001", "数码控 / 摄影爱好者", "user", 20000),
            ("bob", h("123456"), "鲍勃", "bob@sh.com", "13800000002", "运动达人，常年出闲置", "user", 15000),
            ("carol", h("123456"), "卡罗尔", "carol@sh.com", "13800000003", "美妆博主 / 好物分享", "user", 18000),
            ("david", h("123456"), "大卫", "david@sh.com", "13800000004", "游戏收藏家", "user", 12000),
        ]
        cur.executemany(
            "INSERT INTO users (username,password,nickname,email,phone,bio,role,balance) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
            users,
        )
        print("[init_db] 用户种子数据写入完成")

    # 商品
    cur.execute("SELECT COUNT(*) FROM products")
    if cur.fetchone()[0] == 0:
        cur.execute("SELECT id FROM users WHERE role='user' ORDER BY id")
        uids = [r[0] for r in cur.fetchall()]
        rows = []
        for i, p in enumerate(SEED_PRODUCTS):
            seller = uids[i % len(uids)]
            title, desc, price, orig, cond, cat, cover, loc, tags, feat = p
            rows.append((seller, cat, title, desc, price, orig, cond, cover, cover, loc, tags, feat))
        cur.executemany(
            """INSERT INTO products
               (seller_id,category_id,title,description,price,original_price,`condition`,images,cover,location,tags,is_featured)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            rows,
        )
        print(f"[init_db] 商品种子数据写入完成 ({len(rows)} 条)")

    # 通知
    cur.execute("SELECT COUNT(*) FROM notifications")
    if cur.fetchone()[0] == 0:
        cur.execute("SELECT id FROM users")
        for (uid,) in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id,type,title,content) VALUES (%s,%s,%s,%s)",
                (uid, "system", "欢迎来到二手集市 🎉", "完善个人资料即可获得新人礼包，快去逛逛吧！"),
            )

    cur.close()
    conn.close()
    print("[init_db] 数据库初始化全部完成 ✅")


if __name__ == "__main__":
    init_db()
