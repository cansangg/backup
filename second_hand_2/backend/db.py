# -*- coding: utf-8 -*-
"""MySQL 连接池 + Redis 封装 + 缓存工具"""
import json
import time
import threading

import pymysql
import pymysql.cursors
from dbutils.pooled_db import PooledDB
import redis as redislib

from config import MYSQL, REDIS

_pool = None
_pool_lock = threading.Lock()
redis_client = None


def init_pool():
    """初始化 MySQL 连接池（幂等）。"""
    global _pool
    if _pool is not None:
        return _pool
    with _pool_lock:
        if _pool is None:
            _pool = PooledDB(
                creator=pymysql,
                maxconnections=24,
                mincached=2,
                maxcached=10,
                blocking=True,
                ping=1,
                host=MYSQL["host"],
                port=MYSQL["port"],
                user=MYSQL["user"],
                password=MYSQL["password"],
                database=MYSQL["database"],
                charset=MYSQL["charset"],
                cursorclass=pymysql.cursors.DictCursor,
                autocommit=True,
            )
    return _pool


def init_redis():
    """初始化 Redis 客户端（幂等）。"""
    global redis_client
    if redis_client is not None:
        return redis_client
    redis_client = redislib.Redis(
        host=REDIS["host"],
        port=REDIS["port"],
        db=REDIS["db"],
        password=REDIS["password"],
        decode_responses=REDIS["decode_responses"],
        socket_connect_timeout=3,
        socket_timeout=3,
        health_check_interval=30,
    )
    return redis_client


def get_conn():
    if _pool is None:
        init_pool()
    return _pool.connection()


# ---------------------------------------------------------------- SQL helpers
def query(sql, args=None):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, args or ())
            return cur.fetchall()
    finally:
        conn.close()


def query_one(sql, args=None):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, args or ())
            return cur.fetchone()
    finally:
        conn.close()


def execute(sql, args=None):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            return cur.execute(sql, args or ())
    finally:
        conn.close()


def insert(sql, args=None):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, args or ())
            return cur.lastrowid
    finally:
        conn.close()


class Transaction:
    """事务上下文管理器：with Transaction() as cur: ..."""

    def __enter__(self):
        self.conn = get_conn()
        self.conn.begin()
        self.cur = self.conn.cursor()
        return self.cur

    def __exit__(self, exc_type, exc, tb):
        try:
            if exc_type is None:
                self.conn.commit()
            else:
                self.conn.rollback()
        finally:
            try:
                self.cur.close()
            finally:
                self.conn.close()
        return False


# ---------------------------------------------------------------- Redis helpers
def cache_get(key):
    try:
        return redis_client.get(key)
    except Exception:
        return None


def cache_set(key, value, ttl=60):
    try:
        if not isinstance(value, (str, bytes)):
            value = json.dumps(value, ensure_ascii=False)
        redis_client.setex(key, ttl, value)
    except Exception:
        pass


def cache_del(*keys):
    try:
        if keys:
            redis_client.delete(*keys)
    except Exception:
        pass


def cache_get_json(key):
    raw = cache_get(key)
    if not raw:
        return None
    try:
        return json.loads(raw)
    except Exception:
        return None


def cache_set_json(key, value, ttl=60):
    cache_set(key, json.dumps(value, ensure_ascii=False), ttl)


def cache_clear_prefix(prefix):
    try:
        for k in redis_client.scan_iter(match=prefix + "*", count=200):
            redis_client.delete(k)
    except Exception:
        pass


def incr_counter(key, ttl=None):
    try:
        val = redis_client.incr(key)
        if ttl:
            redis_client.expire(key, ttl)
        return val
    except Exception:
        return 0


def rate_limit(key, limit, window):
    """滑动窗口简易限流，返回 True 表示允许。"""
    try:
        now = time.time()
        pipe = redis_client.pipeline()
        pipe.zremrangebyscore(key, 0, now - window)
        pipe.zadd(key, {str(now): now})
        pipe.zcard(key)
        pipe.expire(key, window)
        _, _, count, _ = pipe.execute()
        return count <= limit
    except Exception:
        return True
