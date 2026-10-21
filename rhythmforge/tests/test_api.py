"""
RhythmForge — 后端 API 集成测试
运行: python tests/test_api.py [base_url]
"""
import json
import sys
import urllib.request
import urllib.error

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8900"
PASS = 0
FAIL = 0


def req(path, method="GET", body=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method,
                               headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  ✅ {name}")
    else:
        FAIL += 1
        print(f"  ❌ {name} {extra}")


def main():
    print(f"\n=== RhythmForge API 测试 @ {BASE} ===\n")

    # 1. 健康检查
    st, d = req("/api/health")
    check("健康检查 200", st == 200, st)
    check("服务名正确", d.get("service") == "rhythmforge", d)

    # 2. 统计
    st, d = req("/api/stats")
    check("统计接口 200", st == 200, st)
    check("含 beatmaps 字段", "beatmaps" in d, d)

    # 3. 谱面列表
    st, d = req("/api/beatmaps")
    check("谱面列表 200", st == 200, st)
    bms = d.get("beatmaps", [])
    check("谱面数量 >= 8", len(bms) >= 8, len(bms))

    # 4. 谱面详情
    if bms:
        slug = bms[0]["slug"]
        st, d = req(f"/api/beatmaps/{slug}")
        check("谱面详情 200", st == 200, st)
        check("含音符数据", "data" in d and "notes" in d.get("data", {}), d.keys())
        check("音符数量 > 0", len(d["data"]["notes"]) > 0)

    # 5. 创建玩家
    st, d = req("/api/player", "POST", {"nickname": "TestBot", "token": "test-token-123"})
    check("创建玩家 200", st == 200, st)
    check("返回玩家信息", "player" in d, d)

    # 6. 获取玩家
    st, d = req("/api/player/test-token-123")
    check("获取玩家 200", st == 200, st)
    check("昵称正确", d.get("player", {}).get("nickname") == "TestBot", d)

    # 7. 提交成绩
    if bms:
        slug = bms[0]["slug"]
        st, d = req("/api/score", "POST", {
            "token": "test-token-123", "slug": slug,
            "score": 123456, "max_combo": 100, "accuracy": 98.5,
            "perfect": 90, "great": 8, "good": 2, "miss": 0,
            "full_combo": True, "grade": "S",
        })
        check("提交成绩 200", st == 200, st)
        check("返回排名", "rank" in d, d)

    # 8. 排行榜
    if bms:
        slug = bms[0]["slug"]
        st, d = req(f"/api/leaderboard/{slug}")
        check("单曲榜 200", st == 200, st)
        check("榜单非空", len(d.get("leaderboard", [])) > 0, d)

    st, d = req("/api/leaderboard")
    check("全局榜 200", st == 200, st)

    # 9. 玩家历史
    st, d = req("/api/player/test-token-123/history")
    check("历史成绩 200", st == 200, st)
    check("历史非空", len(d.get("history", [])) > 0, d)

    # 10. 创建房间
    st, d = req("/api/room", "POST", {"name": "TestRoom", "slug": bms[0]["slug"],
                                      "token": "test-token-123"})
    check("创建房间 200", st == 200, st)
    code = d.get("room", {}).get("code")
    check("房间码 6 位", code and len(code) == 6, code)

    # 11. 获取房间
    if code:
        st, d = req(f"/api/room/{code}")
        check("获取房间 200", st == 200, st)

    # 12. 404
    st, d = req("/api/beatmaps/nonexistent-slug")
    check("不存在谱面返回 404", st == 404, st)

    print(f"\n=== 结果: {PASS} 通过, {FAIL} 失败 ===\n")
    sys.exit(0 if FAIL == 0 else 1)


if __name__ == "__main__":
    main()
