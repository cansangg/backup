# -*- coding: utf-8 -*-
"""
QuizMaster 自动答题脚本
流程: 登录 -> 抓题 -> 智能作答 -> 提交 -> 展示成绩
"""
import time
import sys
import requests

BASE = "http://127.0.0.1:5000"

# 颜色输出
class C:
    G = "\033[92m"; Y = "\033[93m"; B = "\033[94m"
    R = "\033[91m"; C = "\033[96m"; E = "\033[0m"; BOLD = "\033[1m"

def log(tag, msg, color=C.C):
    print(f"{color}[{tag}]{C.E} {msg}")
    sys.stdout.flush()

def slow(msg, delay=0.4):
    """逐字打印，营造过程感"""
    for ch in msg:
        sys.stdout.write(ch)
        sys.stdout.flush()
        time.sleep(delay / len(msg) if len(msg) else 0)
    print()

# ---------------- 知识库（模拟"智能作答"） ----------------
KNOWLEDGE = {
    "Python 中用于定义函数的关键字是？": "def",
    "HTTP 状态码 404 表示？": "资源未找到",
    "下列哪个不是 Python 的内置数据类型？": "array",
    "SQL 中用于查询数据的关键字是？": "SELECT",
    "Linux 中查看当前目录的命令是？": "pwd",
    "HTML 中用于创建超链接的标签是？": "<a>",
    "二进制 1010 对应的十进制是？": "10",
    "Git 中提交代码的命令是？": "git commit",
}

def solve(question, options):
    """根据知识库作答；若无匹配则用启发式规则"""
    if question in KNOWLEDGE:
        ans = KNOWLEDGE[question]
        if ans in options:
            return ans, "知识库命中"
    # 启发式：选最长的选项（占位策略）
    return max(options, key=len), "启发式猜测"

def main():
    print(f"\n{C.BOLD}{C.B}{'='*56}{C.E}")
    print(f"{C.BOLD}{C.B}   🤖 QuizMaster 自动答题脚本 启动{C.E}")
    print(f"{C.BOLD}{C.B}{'='*56}{C.E}\n")

    s = requests.Session()

    # ---- 1. 登录 ----
    log("步骤1", "正在登录答题网站...", C.Y)
    time.sleep(0.5)
    r = s.post(f"{BASE}/login", data={"username": "student", "password": "123456"},
               allow_redirects=False)
    if r.status_code in (302, 200):
        log("登录", f"✅ 登录成功 (状态码 {r.status_code})", C.G)
    else:
        log("登录", f"❌ 登录失败 (状态码 {r.status_code})", C.R)
        return
    time.sleep(0.4)

    # ---- 2. 抓取题目 ----
    log("步骤2", "正在抓取题目列表...", C.Y)
    time.sleep(0.5)
    questions = s.get(f"{BASE}/api/questions").json()
    log("抓题", f"✅ 共获取到 {C.BOLD}{len(questions)}{C.E} 道题目", C.G)
    print()

    # ---- 3. 逐题作答 ----
    log("步骤3", "开始逐题作答...", C.Y)
    print(f"{C.B}{'-'*56}{C.E}")
    answers = {}
    for i, q in enumerate(questions, 1):
        qid = q["id"]
        qtext = q["q"]
        opts = q["options"]
        ans, how = solve(qtext, opts)

        print(f"\n{C.BOLD}第 {i} 题{C.E}: {qtext}")
        for opt in opts:
            mark = f"{C.G}◉{C.E}" if opt == ans else "○"
            print(f"    {mark} {opt}")
        slow(f"    {C.Y}→ 选择: {C.BOLD}{ans}{C.E}  ({how})", 0.5)
        answers[f"q{qid}"] = ans
        time.sleep(0.3)

    print(f"\n{C.B}{'-'*56}{C.E}")

    # ---- 4. 提交答卷 ----
    log("步骤4", "正在提交答卷...", C.Y)
    time.sleep(0.6)
    res = s.post(f"{BASE}/api/submit", json=answers).json()
    log("提交", "✅ 答卷已提交", C.G)
    time.sleep(0.4)

    # ---- 5. 展示成绩 ----
    print(f"\n{C.BOLD}{C.B}{'='*56}{C.E}")
    print(f"{C.BOLD}{C.G}   🎉 答题完成！成绩单{C.E}")
    print(f"{C.BOLD}{C.B}{'='*56}{C.E}")
    print(f"   得分   : {C.BOLD}{C.G}{res['score']}{C.E} / {res['total']}")
    print(f"   正确率 : {C.BOLD}{C.G}{res['rate']}%{C.E}")
    print(f"{C.B}{'-'*56}{C.E}")
    print(f"   {C.BOLD}逐题详情:{C.E}")
    for d in res["detail"]:
        icon = f"{C.G}✔{C.E}" if d["ok"] else f"{C.R}✘{C.E}"
        print(f"   {icon} 第{d['id']}题  你的答案: {d['chosen']:<12} 正确答案: {d['correct']}")
    print(f"{C.BOLD}{C.B}{'='*56}{C.E}\n")

if __name__ == "__main__":
    main()
