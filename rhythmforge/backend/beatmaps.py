"""
RhythmForge — 内置谱面库
============================================================
程序化生成 + 手工编排的谱面集合。

谱面格式:
{
  "slug": "neon-drive",
  "title": "Neon Drive",
  "artist": "Synthwave Collective",
  "difficulty": 3,          # 1..10
  "bpm": 128,
  "duration_ms": 90000,
  "charter": "system",
  "data": {
     "lanes": 4,
     "notes": [ {"t": 1200, "lane": 0, "type": "tap"}, ... ],
     "bpm": 128,
     "offset": 0
  }
}
音符类型: tap(单击) / hold(长按, 带 dur) / flick(滑动)
"""
from __future__ import annotations

import math
import random
from typing import Any, Dict, List

LANES = 4


def _note(t: int, lane: int, ntype: str = "tap", dur: int = 0) -> Dict[str, Any]:
    n = {"t": int(t), "lane": int(lane), "type": ntype}
    if ntype == "hold":
        n["dur"] = int(dur)
    return n


def _build_pattern(bpm: int, bars: int, difficulty: int, seed: int,
                   style: str = "mixed") -> List[Dict[str, Any]]:
    """按难度程序化生成谱面音符。"""
    rng = random.Random(seed)
    beat = 60000.0 / bpm          # 一拍的毫秒数
    notes: List[Dict[str, Any]] = []
    t = 2000.0                    # 前奏留白 2s

    density = 0.35 + difficulty * 0.06      # 每拍出音符概率
    hold_chance = 0.05 + difficulty * 0.02
    flick_chance = 0.03 + difficulty * 0.015

    for bar in range(bars):
        # 每小节 4 拍
        for b in range(4):
            base = t + b * beat
            # 主拍
            if rng.random() < density:
                lane = rng.randrange(LANES)
                r = rng.random()
                if r < hold_chance and difficulty >= 3:
                    dur = beat * rng.choice([1, 2])
                    notes.append(_note(base, lane, "hold", dur))
                elif r < hold_chance + flick_chance and difficulty >= 4:
                    notes.append(_note(base, lane, "flick"))
                else:
                    notes.append(_note(base, lane, "tap"))
            # 八分音符 (高难度)
            if difficulty >= 5 and rng.random() < density * 0.7:
                lane = rng.randrange(LANES)
                notes.append(_note(base + beat / 2, lane, "tap"))
            # 十六分音符连打 (极高难度)
            if difficulty >= 8 and rng.random() < 0.35:
                lane = rng.randrange(LANES)
                for k in (1, 2, 3):
                    notes.append(_note(base + beat * k / 4, lane, "tap"))
        # 小节间偶尔加双押
        if difficulty >= 6 and rng.random() < 0.25:
            l1, l2 = rng.sample(range(LANES), 2)
            notes.append(_note(t + 4 * beat, l1, "tap"))
            notes.append(_note(t + 4 * beat, l2, "tap"))
        t += 4 * beat

    # 去重 + 排序
    seen = set()
    uniq: List[Dict[str, Any]] = []
    for n in sorted(notes, key=lambda x: (x["t"], x["lane"])):
        key = (n["t"], n["lane"])
        if key in seen:
            continue
        seen.add(key)
        uniq.append(n)
    return uniq


def _make(slug: str, title: str, artist: str, difficulty: int, bpm: int,
          bars: int, seed: int, charter: str = "system") -> Dict[str, Any]:
    notes = _build_pattern(bpm, bars, difficulty, seed)
    beat = 60000.0 / bpm
    duration = int(2000 + bars * 4 * beat + 2000)
    return {
        "slug": slug,
        "title": title,
        "artist": artist,
        "difficulty": difficulty,
        "bpm": bpm,
        "duration_ms": duration,
        "note_count": len(notes),
        "charter": charter,
        "data": {"lanes": LANES, "notes": notes, "bpm": bpm, "offset": 0},
    }


# ---------------------------------------------------------------------------
# 内置曲目表 (8 首, 覆盖 1..10 难度)
# ---------------------------------------------------------------------------
BUILTIN_BEATMAPS: List[Dict[str, Any]] = [
    _make("tutorial-pulse", "Tutorial Pulse", "RhythmForge", 1, 90, 16, 1001),
    _make("neon-drive", "Neon Drive", "Synthwave Collective", 3, 128, 24, 2002),
    _make("cyber-rain", "Cyber Rain", "Aoi Kaze", 4, 140, 28, 3003),
    _make("starlight-rush", "Starlight Rush", "Luna Echo", 5, 150, 32, 4004),
    _make("gravity-well", "Gravity Well", "Nova Pulse", 6, 160, 36, 5005),
    _make("hyper-circuit", "Hyper Circuit", "Volt Machine", 7, 172, 40, 6006),
    _make("quantum-frenzy", "Quantum Frenzy", "Entropy", 8, 185, 44, 7007),
    _make("apocalypse-core", "Apocalypse Core", "Final Boss", 10, 200, 52, 8008),
]


def seed_beatmaps(db) -> int:
    """将内置谱面写入数据库 (幂等)。返回写入数量。"""
    n = 0
    for bm in BUILTIN_BEATMAPS:
        db.save_beatmap(bm)
        n += 1
    return n
