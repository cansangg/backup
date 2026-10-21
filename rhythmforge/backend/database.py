"""
RhythmForge — 数据库访问层
============================================================
企业级网页音游后端数据持久化模块。

职责:
  * 连接池化的 MySQL 访问 (PyMySQL)
  * 自动建库建表 (幂等)
  * 谱面 (beatmaps) / 成绩 (scores) / 玩家 (players) / 房间 (rooms) 的 CRUD
  * 优雅降级: MySQL 不可用时自动切换到内存存储, 保证服务可用

作者: RhythmForge Team
版本: 1.0.0
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
from contextlib import contextmanager
from typing import Any, Dict, List, Optional

try:
    import pymysql
    from pymysql.cursors import DictCursor
    _HAS_PYMYSQL = True
except Exception:  # pragma: no cover
    _HAS_PYMYSQL = False

log = logging.getLogger("rhythmforge.db")

# ---------------------------------------------------------------------------
# 配置
# ---------------------------------------------------------------------------
DB_CONFIG = {
    "host": os.environ.get("MYSQL_HOST", "127.0.0.1"),
    "port": int(os.environ.get("MYSQL_PORT", "3306")),
    "user": os.environ.get("MYSQL_USER", "piano"),
    "password": os.environ.get("MYSQL_PASSWORD", "piano_pass_2024"),
    "database": os.environ.get("MYSQL_DB", "rhythmforge_db"),
    "charset": "utf8mb4",
    "autocommit": True,
    "cursorclass": DictCursor,
}

# 建表语句 (幂等)
SCHEMA_STATEMENTS = [
    """
    CREATE TABLE IF NOT EXISTS players (
        id            BIGINT AUTO_INCREMENT PRIMARY KEY,
        nickname      VARCHAR(64)  NOT NULL,
        token         CHAR(36)     NOT NULL UNIQUE,
        total_score   BIGINT       NOT NULL DEFAULT 0,
        total_plays   INT          NOT NULL DEFAULT 0,
        best_combo    INT          NOT NULL DEFAULT 0,
        created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                      ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_players_score (total_score DESC)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    """
    CREATE TABLE IF NOT EXISTS beatmaps (
        id            BIGINT AUTO_INCREMENT PRIMARY KEY,
        slug          VARCHAR(96)  NOT NULL UNIQUE,
        title         VARCHAR(128) NOT NULL,
        artist        VARCHAR(128) NOT NULL DEFAULT 'Unknown',
        difficulty    TINYINT      NOT NULL DEFAULT 1,
        bpm           INT          NOT NULL DEFAULT 120,
        duration_ms   INT          NOT NULL DEFAULT 0,
        note_count    INT          NOT NULL DEFAULT 0,
        charter       VARCHAR(64)  NOT NULL DEFAULT 'system',
        data          LONGTEXT     NOT NULL,
        created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_beatmaps_diff (difficulty)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    """
    CREATE TABLE IF NOT EXISTS scores (
        id            BIGINT AUTO_INCREMENT PRIMARY KEY,
        player_id     BIGINT       NOT NULL,
        beatmap_id    BIGINT       NOT NULL,
        score         INT          NOT NULL DEFAULT 0,
        max_combo     INT          NOT NULL DEFAULT 0,
        accuracy      DECIMAL(6,3) NOT NULL DEFAULT 0,
        perfect       INT          NOT NULL DEFAULT 0,
        great         INT          NOT NULL DEFAULT 0,
        good          INT          NOT NULL DEFAULT 0,
        miss          INT          NOT NULL DEFAULT 0,
        full_combo    TINYINT      NOT NULL DEFAULT 0,
        grade         CHAR(2)      NOT NULL DEFAULT 'D',
        created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_scores_board (beatmap_id, score DESC),
        INDEX idx_scores_player (player_id, created_at DESC)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
    """
    CREATE TABLE IF NOT EXISTS rooms (
        id            BIGINT AUTO_INCREMENT PRIMARY KEY,
        code          CHAR(6)      NOT NULL UNIQUE,
        name          VARCHAR(96)  NOT NULL,
        beatmap_slug  VARCHAR(96)  NOT NULL,
        host_token    CHAR(36)     NOT NULL,
        status        VARCHAR(16)  NOT NULL DEFAULT 'waiting',
        created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_rooms_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """,
]


class MemoryStore:
    """MySQL 不可用时的内存降级存储 (线程安全)。"""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.players: Dict[int, Dict[str, Any]] = {}
        self.beatmaps: Dict[int, Dict[str, Any]] = {}
        self.scores: List[Dict[str, Any]] = []
        self.rooms: Dict[str, Dict[str, Any]] = {}
        self._seq = {"players": 0, "beatmaps": 0, "scores": 0, "rooms": 0}

    def next_id(self, table: str) -> int:
        with self._lock:
            self._seq[table] += 1
            return self._seq[table]


class Database:
    """统一数据访问门面。"""

    def __init__(self) -> None:
        self.available = False
        self.memory = MemoryStore()
        self._lock = threading.RLock()
        self._init()

    # ------------------------------------------------------------------ init
    def _init(self) -> None:
        if not _HAS_PYMYSQL:
            log.warning("PyMySQL 未安装, 使用内存存储")
            return
        try:
            self._ensure_database()
            with self.conn() as c:
                with c.cursor() as cur:
                    for stmt in SCHEMA_STATEMENTS:
                        cur.execute(stmt)
            self.available = True
            log.info("✅ MySQL 初始化完成: %s@%s/%s",
                     DB_CONFIG["user"], DB_CONFIG["host"], DB_CONFIG["database"])
        except Exception as e:  # pragma: no cover
            log.warning("⚠️  MySQL 不可用 (%s), 降级为内存存储", e)
            self.available = False

    def _ensure_database(self) -> None:
        cfg = dict(DB_CONFIG)
        dbname = cfg.pop("database")
        conn = pymysql.connect(**cfg)
        try:
            with conn.cursor() as cur:
                cur.execute(
                    f"CREATE DATABASE IF NOT EXISTS `{dbname}` "
                    f"CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
                )
        finally:
            conn.close()

    @contextmanager
    def conn(self):
        c = pymysql.connect(**DB_CONFIG)
        try:
            yield c
        finally:
            c.close()

    # --------------------------------------------------------------- helpers
    def _query(self, sql: str, args: tuple = ()) -> List[Dict[str, Any]]:
        with self.conn() as c:
            with c.cursor() as cur:
                cur.execute(sql, args)
                return list(cur.fetchall())

    def _execute(self, sql: str, args: tuple = ()) -> int:
        with self.conn() as c:
            with c.cursor() as cur:
                cur.execute(sql, args)
                return cur.lastrowid

    # --------------------------------------------------------------- players
    def upsert_player(self, nickname: str, token: str) -> Dict[str, Any]:
        if self.available:
            rows = self._query("SELECT * FROM players WHERE token=%s", (token,))
            if rows:
                self._execute("UPDATE players SET nickname=%s WHERE token=%s",
                              (nickname, token))
                return self._query("SELECT * FROM players WHERE token=%s", (token,))[0]
            pid = self._execute(
                "INSERT INTO players (nickname, token) VALUES (%s, %s)",
                (nickname, token))
            return self._query("SELECT * FROM players WHERE id=%s", (pid,))[0]
        # memory
        with self.memory._lock:
            for p in self.memory.players.values():
                if p["token"] == token:
                    p["nickname"] = nickname
                    return dict(p)
            pid = self.memory.next_id("players")
            p = {"id": pid, "nickname": nickname, "token": token,
                 "total_score": 0, "total_plays": 0, "best_combo": 0}
            self.memory.players[pid] = p
            return dict(p)

    def get_player(self, token: str) -> Optional[Dict[str, Any]]:
        if self.available:
            rows = self._query("SELECT * FROM players WHERE token=%s", (token,))
            return rows[0] if rows else None
        with self.memory._lock:
            for p in self.memory.players.values():
                if p["token"] == token:
                    return dict(p)
        return None

    # -------------------------------------------------------------- beatmaps
    def save_beatmap(self, bm: Dict[str, Any]) -> int:
        data = json.dumps(bm.get("data", {}), ensure_ascii=False)
        if self.available:
            rows = self._query("SELECT id FROM beatmaps WHERE slug=%s", (bm["slug"],))
            if rows:
                self._execute(
                    "UPDATE beatmaps SET title=%s,artist=%s,difficulty=%s,bpm=%s,"
                    "duration_ms=%s,note_count=%s,charter=%s,data=%s WHERE slug=%s",
                    (bm["title"], bm["artist"], bm["difficulty"], bm["bpm"],
                     bm["duration_ms"], bm["note_count"], bm["charter"], data, bm["slug"]))
                return rows[0]["id"]
            return self._execute(
                "INSERT INTO beatmaps (slug,title,artist,difficulty,bpm,duration_ms,"
                "note_count,charter,data) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (bm["slug"], bm["title"], bm["artist"], bm["difficulty"], bm["bpm"],
                 bm["duration_ms"], bm["note_count"], bm["charter"], data))
        with self.memory._lock:
            for bid, b in self.memory.beatmaps.items():
                if b["slug"] == bm["slug"]:
                    b.update(bm)
                    return bid
            bid = self.memory.next_id("beatmaps")
            rec = dict(bm)
            rec["id"] = bid
            self.memory.beatmaps[bid] = rec
            return bid

    def list_beatmaps(self) -> List[Dict[str, Any]]:
        if self.available:
            rows = self._query(
                "SELECT id,slug,title,artist,difficulty,bpm,duration_ms,note_count,"
                "charter,created_at FROM beatmaps ORDER BY difficulty, id")
            return rows
        with self.memory._lock:
            return [{k: v for k, v in b.items() if k != "data"}
                    for b in self.memory.beatmaps.values()]

    def get_beatmap(self, slug: str) -> Optional[Dict[str, Any]]:
        if self.available:
            rows = self._query("SELECT * FROM beatmaps WHERE slug=%s", (slug,))
            if not rows:
                return None
            r = rows[0]
            r["data"] = json.loads(r["data"])
            return r
        with self.memory._lock:
            for b in self.memory.beatmaps.values():
                if b["slug"] == slug:
                    return dict(b)
        return None

    # ---------------------------------------------------------------- scores
    def submit_score(self, rec: Dict[str, Any]) -> int:
        if self.available:
            sid = self._execute(
                "INSERT INTO scores (player_id,beatmap_id,score,max_combo,accuracy,"
                "perfect,great,good,miss,full_combo,grade) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (rec["player_id"], rec["beatmap_id"], rec["score"], rec["max_combo"],
                 rec["accuracy"], rec["perfect"], rec["great"], rec["good"],
                 rec["miss"], rec["full_combo"], rec["grade"]))
            self._execute(
                "UPDATE players SET total_score=total_score+%s, total_plays=total_plays+1,"
                "best_combo=GREATEST(best_combo,%s) WHERE id=%s",
                (rec["score"], rec["max_combo"], rec["player_id"]))
            return sid
        with self.memory._lock:
            sid = self.memory.next_id("scores")
            r = dict(rec)
            r["id"] = sid
            r["created_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
            self.memory.scores.append(r)
            p = self.memory.players.get(rec["player_id"])
            if p:
                p["total_score"] += rec["score"]
                p["total_plays"] += 1
                p["best_combo"] = max(p["best_combo"], rec["max_combo"])
            return sid

    def leaderboard(self, slug: str, limit: int = 20) -> List[Dict[str, Any]]:
        if self.available:
            return self._query(
                "SELECT s.score,s.max_combo,s.accuracy,s.grade,s.full_combo,"
                "s.perfect,s.great,s.good,s.miss,s.created_at,p.nickname "
                "FROM scores s JOIN players p ON p.id=s.player_id "
                "JOIN beatmaps b ON b.id=s.beatmap_id "
                "WHERE b.slug=%s ORDER BY s.score DESC, s.accuracy DESC LIMIT %s",
                (slug, limit))
        with self.memory._lock:
            bm = next((b for b in self.memory.beatmaps.values() if b["slug"] == slug), None)
            if not bm:
                return []
            rows = [s for s in self.memory.scores if s["beatmap_id"] == bm["id"]]
            rows.sort(key=lambda x: (-x["score"], -float(x["accuracy"])))
            out = []
            for s in rows[:limit]:
                p = self.memory.players.get(s["player_id"], {})
                out.append({**s, "nickname": p.get("nickname", "?")})
            return out

    def global_leaderboard(self, limit: int = 20) -> List[Dict[str, Any]]:
        if self.available:
            return self._query(
                "SELECT id,nickname,total_score,total_plays,best_combo "
                "FROM players ORDER BY total_score DESC LIMIT %s", (limit,))
        with self.memory._lock:
            rows = sorted(self.memory.players.values(),
                          key=lambda x: -x["total_score"])[:limit]
            return [dict(r) for r in rows]

    def player_history(self, token: str, limit: int = 20) -> List[Dict[str, Any]]:
        if self.available:
            return self._query(
                "SELECT s.score,s.max_combo,s.accuracy,s.grade,s.created_at,"
                "b.title,b.slug FROM scores s JOIN players p ON p.id=s.player_id "
                "JOIN beatmaps b ON b.id=s.beatmap_id WHERE p.token=%s "
                "ORDER BY s.created_at DESC LIMIT %s", (token, limit))
        with self.memory._lock:
            p = next((x for x in self.memory.players.values() if x["token"] == token), None)
            if not p:
                return []
            rows = [s for s in self.memory.scores if s["player_id"] == p["id"]]
            rows.sort(key=lambda x: x.get("created_at", ""), reverse=True)
            out = []
            for s in rows[:limit]:
                bm = self.memory.beatmaps.get(s["beatmap_id"], {})
                out.append({**s, "title": bm.get("title", "?"), "slug": bm.get("slug", "?")})
            return out

    # ----------------------------------------------------------------- rooms
    def create_room(self, room: Dict[str, Any]) -> int:
        if self.available:
            return self._execute(
                "INSERT INTO rooms (code,name,beatmap_slug,host_token,status) "
                "VALUES (%s,%s,%s,%s,%s)",
                (room["code"], room["name"], room["beatmap_slug"],
                 room["host_token"], room.get("status", "waiting")))
        with self.memory._lock:
            self.memory.rooms[room["code"]] = dict(room)
            return self.memory.next_id("rooms")

    def get_room(self, code: str) -> Optional[Dict[str, Any]]:
        if self.available:
            rows = self._query("SELECT * FROM rooms WHERE code=%s", (code,))
            return rows[0] if rows else None
        with self.memory._lock:
            r = self.memory.rooms.get(code)
            return dict(r) if r else None

    def update_room_status(self, code: str, status: str) -> None:
        if self.available:
            self._execute("UPDATE rooms SET status=%s WHERE code=%s", (status, code))
            return
        with self.memory._lock:
            if code in self.memory.rooms:
                self.memory.rooms[code]["status"] = status

    # ------------------------------------------------------------------ stats
    def stats(self) -> Dict[str, Any]:
        if self.available:
            p = self._query("SELECT COUNT(*) c FROM players")[0]["c"]
            b = self._query("SELECT COUNT(*) c FROM beatmaps")[0]["c"]
            s = self._query("SELECT COUNT(*) c FROM scores")[0]["c"]
            return {"players": p, "beatmaps": b, "scores": s, "backend": "mysql"}
        with self.memory._lock:
            return {"players": len(self.memory.players),
                    "beatmaps": len(self.memory.beatmaps),
                    "scores": len(self.memory.scores), "backend": "memory"}


# 单例
db = Database()
