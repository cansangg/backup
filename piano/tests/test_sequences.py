#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""序列 API 端到端测试（MySQL 持久化）"""
import json
import urllib.request
import urllib.error
import urllib.parse

BASE = "http://127.0.0.1:8899"
results = []


def req(method, path, body=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if data:
        r.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


def check(name, cond, extra=""):
    results.append((name, bool(cond), extra))


# 1. 健康检查含数据库状态
st, d = req("GET", "/api/health")
check("健康检查含 database 字段", d.get("database") == "connected", d.get("database"))

# 2. 创建序列
notes = [
    {"midi": 60, "start_ms": 0, "duration_ms": 400, "velocity": 0.8},
    {"midi": 62, "start_ms": 400, "duration_ms": 400, "velocity": 0.85},
    {"midi": 64, "start_ms": 800, "duration_ms": 800, "velocity": 0.9},
]
st, d = req("POST", "/api/sequences", {
    "name": "自动化测试序列", "bpm": 120, "timbre": "electric",
    "author": "pytest", "notes": notes,
})
check("创建序列返回 201", st == 201, str(st))
seq_id = d.get("sequence", {}).get("id")
check("创建返回 id", seq_id is not None)
check("音符数量正确", d.get("sequence", {}).get("note_count") == 3)
check("时长计算正确 (1600ms)", d.get("sequence", {}).get("duration_ms") == 1600, str(d.get("sequence", {}).get("duration_ms")))

# 3. 列表
st, d = req("GET", "/api/sequences")
check("列表返回 ok", d.get("ok") is True)
check("列表包含新序列", any(s["id"] == seq_id for s in d.get("sequences", [])))

# 4. 详情
st, d = req("GET", f"/api/sequences/{seq_id}")
check("详情返回 ok", d.get("ok") is True)
check("详情含 3 个音符", len(d.get("sequence", {}).get("notes", [])) == 3)
check("音符字段完整", all(
    k in d["sequence"]["notes"][0] for k in ("midi", "start_ms", "duration_ms", "velocity")))

# 5. 更新
st, d = req("PUT", f"/api/sequences/{seq_id}", {
    "name": "自动化测试序列(改)", "bpm": 150,
    "notes": [{"midi": 72, "start_ms": 0, "duration_ms": 200, "velocity": 1.0}],
})
check("更新返回 ok", d.get("ok") is True)
check("更新后名称正确", d.get("sequence", {}).get("name") == "自动化测试序列(改)")
check("更新后音符数=1", d.get("sequence", {}).get("note_count") == 1)
check("更新后 BPM=150", d.get("sequence", {}).get("bpm") == 150)

# 6. 搜索
st, d = req("GET", "/api/sequences?q=" + urllib.parse.quote("自动化"))
check("搜索命中", len(d.get("sequences", [])) >= 1)

# 7. 统计
st, d = req("GET", "/api/db/stats")
check("统计接口 ok", d.get("ok") is True)
check("统计含 sequences/notes", "sequences" in d.get("stats", {}) and "notes" in d.get("stats", {}))

# 8. 删除
st, d = req("DELETE", f"/api/sequences/{seq_id}")
check("删除返回 ok", d.get("ok") is True)
st, d = req("GET", f"/api/sequences/{seq_id}")
check("删除后 404", st == 404, str(st))

# 9. 错误处理
st, d = req("POST", "/api/sequences", {"name": "", "notes": []})
check("空名称返回 400", st == 400, str(st))
st, d = req("POST", "/api/sequences", {"name": "x", "notes": "bad"})
check("非法 notes 返回 400", st == 400, str(st))

# 输出
print("\n===== 序列 API 测试 =====")
ok = True
for name, passed, extra in results:
    print(("  ✅ " if passed else "  ❌ ") + name + (f"  [{extra}]" if extra and not passed else ""))
    ok = ok and passed
print("\n" + (f"🎉 全部通过 ({len(results)} 项)" if ok else "⚠️ 存在失败项"))
raise SystemExit(0 if ok else 1)
