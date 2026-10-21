# -*- coding: utf-8 -*-
"""MySQL 连接池 + Redis 客户端封装"""
import threading
import time
import pymysql
from pymysql.cursors import DictCursor
import redis as redis_lib

from config import MYSQL, REDIS


class MySQLPool:
    """轻量级线程安全 MySQL 连接池"""

    def __init__(self, size=8, **cfg):
        self.cfg = cfg
        self.size = size
        self._pool = []
        self._lock = threading.Lock()
        self._sem = threading.Semaphore(size)
        self._init_pool()

    def _new_conn(self):
        return pymysql.connect(
            host=self.cfg["host"],
            port=self.cfg["port"],
            user=self.cfg["user"],
            password=self.cfg["password"],
            database=self.cfg["database"],
            charset=self.cfg["charset"],
            cursorclass=DictCursor,
            autocommit=True,
            connect_timeout=10,
            read_timeout=30,
            write_timeout=30,
        )

    def _init_pool(self):
        for _ in range(self.size):
            try:
                self._pool.append(self._new_conn())
            except Exception as e:
                print(f"[MySQLPool] 初始化连接失败: {e}")

    def acquire(self):
        self._sem.acquire()
        with self._lock:
            if self._pool:
                conn = self._pool.pop()
            else:
                conn = None
        if conn is None:
            conn = self._new_conn()
        try:
            conn.ping(reconnect=True)
        except Exception:
            try:
                conn.close()
            except Exception:
                pass
            conn = self._new_conn()
        return conn

    def release(self, conn):
        with self._lock:
            if len(self._pool) < self.size:
                self._pool.append(conn)
                conn = None
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        self._sem.release()

    def close_all(self):
        with self._lock:
            for c in self._pool:
                try:
                    c.close()
                except Exception:
                    pass
            self._pool.clear()


_pool = None
_pool_lock = threading.Lock()


def get_pool():
    global _pool
    if _pool is None:
        with _pool_lock:
            if _pool is None:
                _pool = MySQLPool(**MYSQL)
    return _pool


class DB:
    """上下文管理器：with DB() as cur: cur.execute(...)"""

    def __enter__(self):
        self.pool = get_pool()
        self.conn = self.pool.acquire()
        self.cur = self.conn.cursor()
        return self.cur

    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            self.cur.close()
        except Exception:
            pass
        self.pool.release(self.conn)
        return False


def query(sql, args=None, one=False):
    with DB() as cur:
        cur.execute(sql, args or ())
        rows = cur.fetchall()
    if one:
        return rows[0] if rows else None
    return rows


def execute(sql, args=None):
    with DB() as cur:
        cur.execute(sql, args or ())
        return cur.lastrowid


def executemany(sql, seq):
    with DB() as cur:
        cur.executemany(sql, seq)
        return cur.rowcount


# ---------------- Redis ----------------
_redis_client = None
_redis_lock = threading.Lock()


def get_redis():
    global _redis_client
    if _redis_client is None:
        with _redis_lock:
            if _redis_client is None:
                _redis_client = redis_lib.Redis(
                    host=REDIS["host"],
                    port=REDIS["port"],
                    db=REDIS["db"],
                    password=REDIS["password"],
                    decode_responses=True,
                    socket_connect_timeout=5,
                    socket_timeout=5,
                    health_check_interval=30,
                )
    return _redis_client


def cache_get(key):
    try:
        return get_redis().get(key)
    except Exception:
        return None


def cache_set(key, value, ex=300):
    try:
        get_redis().set(key, value, ex=ex)
    except Exception:
        pass


def cache_del(*keys):
    try:
        if keys:
            get_redis().delete(*keys)
    except Exception:
        pass


def cache_del_prefix(prefix):
    try:
        r = get_redis()
        for k in r.scan_iter(match=prefix + "*", count=200):
            r.delete(k)
    except Exception:
        pass
