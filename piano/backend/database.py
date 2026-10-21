#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
数据库层 —— MySQL 持久化钢琴序列
表结构：
  sequences       序列元数据
  sequence_notes  序列音符（钢琴卷帘数据）
"""
import os
import json
import logging
from contextlib import contextmanager

import pymysql
from pymysql.cursors import DictCursor

log = logging.getLogger("piano.db")

DB_CONFIG = {
    "host": os.environ.get("MYSQL_HOST", "127.0.0.1"),
    "port": int(os.environ.get("MYSQL_PORT", "3306")),
    "user": os.environ.get("MYSQL_USER", "piano"),
    "password": os.environ.get("MYSQL_PASSWORD", "piano_pass_2024"),
    "database": os.environ.get("MYSQL_DB", "piano_db"),
    "charset": "utf8mb4",
    "cursorclass": DictCursor,
    "autocommit": True,
}

# 建表 DDL
DDL_SEQUENCES = """
CREATE TABLE IF NOT EXISTS sequences (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(128) NOT NULL,
    description VARCHAR(512) DEFAULT '',
    bpm         INT NOT NULL DEFAULT 100,
    timbre      VARCHAR(32) NOT NULL DEFAULT 'grand',
    duration_ms INT NOT NULL DEFAULT 0,
    note_count  INT NOT NULL DEFAULT 0,
    author      VARCHAR(64) DEFAULT '匿名',
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_updated (updated_at),
    INDEX idx_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
"""

DDL_NOTES = """
CREATE TABLE IF NOT EXISTS sequence_notes (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    sequence_id BIGINT NOT NULL,
    midi        TINYINT UNSIGNED NOT NULL,
    start_ms    INT NOT NULL,
    duration_ms INT NOT NULL,
    velocity    FLOAT NOT NULL DEFAULT 0.8,
    INDEX idx_seq (sequence_id),
    CONSTRAINT fk_notes_seq FOREIGN KEY (sequence_id)
        REFERENCES sequences(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
"""


class Database:
    def __init__(self, config=None):
        self.config = config or DB_CONFIG
        self.available = False
        self.error = None

    def init(self):
        """初始化：建库建表。失败时标记不可用，服务仍可降级运行。"""
        try:
            # 先确保数据库存在（用不带 database 的连接）
            cfg = dict(self.config)
            dbname = cfg.pop("database")
            conn = pymysql.connect(**cfg)
            with conn.cursor() as cur:
                cur.execute(
                    f"CREATE DATABASE IF NOT EXISTS `{dbname}` "
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
                )
            conn.close()

            with self.conn() as c:
                with c.cursor() as cur:
                    cur.execute(DDL_SEQUENCES)
                    cur.execute(DDL_NOTES)
            self.available = True
            log.info("✅ MySQL 初始化完成: %s@%s/%s",
                     self.config["user"], self.config["host"], self.config["database"])
        except Exception as e:  # noqa
            self.available = False
            self.error = str(e)
            log.error("❌ MySQL 初始化失败: %s", e)
        return self.available

    @contextmanager
    def conn(self):
        c = pymysql.connect(**self.config)
        try:
            yield c
        finally:
            c.close()

    # ---------------- 序列 CRUD ----------------
    def list_sequences(self, limit=100, offset=0, keyword=None):
        sql = ("SELECT id, name, description, bpm, timbre, duration_ms, "
               "note_count, author, created_at, updated_at FROM sequences")
        args = []
        if keyword:
            sql += " WHERE name LIKE %s OR description LIKE %s"
            args += [f"%{keyword}%", f"%{keyword}%"]
        sql += " ORDER BY updated_at DESC LIMIT %s OFFSET %s"
        args += [int(limit), int(offset)]
        with self.conn() as c, c.cursor() as cur:
            cur.execute(sql, args)
            rows = cur.fetchall()
        for r in rows:
            for k in ("created_at", "updated_at"):
                if r.get(k):
                    r[k] = r[k].strftime("%Y-%m-%d %H:%M:%S")
        return rows

    def get_sequence(self, seq_id):
        with self.conn() as c, c.cursor() as cur:
            cur.execute("SELECT * FROM sequences WHERE id=%s", (seq_id,))
            seq = cur.fetchone()
            if not seq:
                return None
            cur.execute(
                "SELECT midi, start_ms, duration_ms, velocity FROM sequence_notes "
                "WHERE sequence_id=%s ORDER BY start_ms, midi", (seq_id,))
            notes = cur.fetchall()
        for k in ("created_at", "updated_at"):
            if seq.get(k):
                seq[k] = seq[k].strftime("%Y-%m-%d %H:%M:%S")
        seq["notes"] = notes
        return seq

    def create_sequence(self, name, notes, bpm=100, timbre="grand",
                        description="", author="匿名"):
        notes = notes or []
        duration = max([n["start_ms"] + n["duration_ms"] for n in notes], default=0)
        with self.conn() as c, c.cursor() as cur:
            cur.execute(
                "INSERT INTO sequences (name, description, bpm, timbre, duration_ms, "
                "note_count, author) VALUES (%s,%s,%s,%s,%s,%s,%s)",
                (name, description, bpm, timbre, duration, len(notes), author))
            seq_id = cur.lastrowid
            self._insert_notes(cur, seq_id, notes)
        return self.get_sequence(seq_id)

    def update_sequence(self, seq_id, name=None, notes=None, bpm=None,
                        timbre=None, description=None):
        with self.conn() as c, c.cursor() as cur:
            cur.execute("SELECT id FROM sequences WHERE id=%s", (seq_id,))
            if not cur.fetchone():
                return None
            sets, args = [], []
            if name is not None:
                sets.append("name=%s"); args.append(name)
            if bpm is not None:
                sets.append("bpm=%s"); args.append(bpm)
            if timbre is not None:
                sets.append("timbre=%s"); args.append(timbre)
            if description is not None:
                sets.append("description=%s"); args.append(description)
            if notes is not None:
                duration = max([n["start_ms"] + n["duration_ms"] for n in notes], default=0)
                sets += ["duration_ms=%s", "note_count=%s"]
                args += [duration, len(notes)]
            if sets:
                args.append(seq_id)
                cur.execute(f"UPDATE sequences SET {', '.join(sets)} WHERE id=%s", args)
            if notes is not None:
                cur.execute("DELETE FROM sequence_notes WHERE sequence_id=%s", (seq_id,))
                self._insert_notes(cur, seq_id, notes)
        return self.get_sequence(seq_id)

    def delete_sequence(self, seq_id):
        with self.conn() as c, c.cursor() as cur:
            cur.execute("DELETE FROM sequences WHERE id=%s", (seq_id,))
            return cur.rowcount > 0

    def _insert_notes(self, cur, seq_id, notes):
        if not notes:
            return
        rows = []
        for n in notes:
            midi = int(n.get("midi", 60))
            if midi < 0 or midi > 127:
                continue
            rows.append((
                seq_id,
                midi,
                max(0, int(n.get("start_ms", 0))),
                max(1, int(n.get("duration_ms", 200))),
                float(n.get("velocity", 0.8)),
            ))
        if rows:
            cur.executemany(
                "INSERT INTO sequence_notes (sequence_id, midi, start_ms, duration_ms, velocity) "
                "VALUES (%s,%s,%s,%s,%s)", rows)

    def stats(self):
        with self.conn() as c, c.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS c FROM sequences")
            seqs = cur.fetchone()["c"]
            cur.execute("SELECT COUNT(*) AS c FROM sequence_notes")
            notes = cur.fetchone()["c"]
        return {"sequences": seqs, "notes": notes}


# 全局单例
db = Database()
