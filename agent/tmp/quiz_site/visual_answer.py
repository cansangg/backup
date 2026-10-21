# -*- coding: utf-8 -*-
"""
QuizMaster 可视化自动答题脚本 (Playwright 版)
- 用真实浏览器模拟真人操作
- 每一步截图，最后合成视频 + 过程拼图
"""
import os
import time
import shutil
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:5000"
SHOT_DIR = "/tmp/quiz_shots"
VIDEO_DIR = "/tmp/quiz_video"

# 知识库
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

class C:
    G="\033[92m"; Y="\033[93m"; B="\033[94m"; R="\033[91m"; C="\033[96m"; E="\033[0m"; BOLD="\033[1m"

def log(tag, msg, color=C.C):
    print(f"{color}[{tag}]{C.E} {msg}", flush=True)

def main():
    # 清理旧文件
    for d in (SHOT_DIR, VIDEO_DIR):
        if os.path.exists(d):
            shutil.rmtree(d)
        os.makedirs(d, exist_ok=True)

    print(f"\n{C.BOLD}{C.B}{'='*56}{C.E}")
    print(f"{C.BOLD}{C.B}   🎬 QuizMaster 可视化自动答题{C.E}")
    print(f"{C.BOLD}{C.B}{'='*56}{C.E}\n")

    shot_idx = [0]
    def snap(page, name):
        shot_idx[0] += 1
        path = f"{SHOT_DIR}/{shot_idx[0]:02d}_{name}.png"
        page.screenshot(path=path)
        log("截图", f"已保存 {os.path.basename(path)}", C.Y)
        return path

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1000, "height": 800},
            record_video_dir=VIDEO_DIR,
            record_video_size={"width": 1000, "height": 800},
        )
        page = context.new_page()

        # ---- 1. 打开登录页 ----
        log("步骤1", "打开答题网站...", C.Y)
        page.goto(BASE)
        page.wait_for_load_state("networkidle")
        time.sleep(0.8)
        snap(page, "login_page")
        log("打开", f"✅ 页面标题: {page.title()}", C.G)

        # ---- 2. 输入账号密码 ----
        log("步骤2", "输入账号密码...", C.Y)
        page.fill('input[name="username"]', "student")
        time.sleep(0.4)
        snap(page, "input_username")
        page.fill('input[name="password"]', "123456")
        time.sleep(0.4)
        snap(page, "input_password")
        log("输入", "✅ 账号: student / 密码: ******", C.G)

        # ---- 3. 点击登录 ----
        log("步骤3", "点击登录按钮...", C.Y)
        page.click('button[type="submit"]')
        page.wait_for_load_state("networkidle")
        time.sleep(0.8)
        snap(page, "after_login")
        log("登录", f"✅ 已进入答题页: {page.url}", C.G)

        # ---- 4. 逐题作答 ----
        log("步骤4", "开始逐题作答（模拟真人点击）...", C.Y)
        print(f"{C.B}{'-'*56}{C.E}")

        # 获取所有题目块
        questions = page.query_selector_all(".q")
        log("抓题", f"✅ 共 {len(questions)} 道题目", C.G)

        for i, qblock in enumerate(questions, 1):
            title = qblock.query_selector(".q-title").inner_text()
            # 提取题干（去掉序号）
            qtext = title.split(". ", 1)[1] if ". " in title else title
            # 获取选项
            labels = qblock.query_selector_all(".opt")
            options = [lb.inner_text().strip() for lb in labels]

            # 决定答案
            ans = KNOWLEDGE.get(qtext)
            if ans is None or ans not in options:
                ans = max(options, key=len)

            print(f"\n{C.BOLD}第 {i} 题{C.E}: {qtext}")
            for opt in options:
                mark = f"{C.G}◉{C.E}" if opt == ans else "○"
                print(f"    {mark} {opt}")

            # 点击对应选项
            for lb in labels:
                if lb.inner_text().strip() == ans:
                    lb.click()
                    break
            time.sleep(0.5)
            snap(page, f"q{i}_answered")
            log("作答", f"→ 选择: {C.BOLD}{ans}{C.E}", C.G)

        print(f"\n{C.B}{'-'*56}{C.E}")

        # ---- 5. 提交答卷 ----
        log("步骤5", "点击提交答卷...", C.Y)
        page.click('button.submit')
        time.sleep(1.5)
        snap(page, "submitted")
        log("提交", "✅ 答卷已提交", C.G)

        # ---- 6. 成绩页 ----
        time.sleep(1)
        snap(page, "result")
        result_text = page.inner_text("body")
        log("成绩", "✅ 已获取成绩单", C.G)

        # 关闭并保存视频
        context.close()
        browser.close()

    # ---- 7. 合成视频 ----
    print(f"\n{C.BOLD}{C.B}{'='*56}{C.E}")
    log("合成", "正在合成答题过程视频...", C.Y)
    video_files = [f for f in os.listdir(VIDEO_DIR) if f.endswith(".webm")]
    final_video = "/tmp/quiz_answer_process.webm"
    if video_files:
        shutil.move(os.path.join(VIDEO_DIR, video_files[0]), final_video)
        size = os.path.getsize(final_video) / 1024
        log("视频", f"✅ 已保存: {final_video} ({size:.0f} KB)", C.G)

    # ---- 8. 生成过程拼图 ----
    log("拼图", "正在生成过程拼图...", C.Y)
    shots = sorted([f for f in os.listdir(SHOT_DIR) if f.endswith(".png")])
    log("截图", f"✅ 共 {len(shots)} 张过程截图，位于 {SHOT_DIR}", C.G)

    # ---- 9. 打印成绩 ----
    print(f"\n{C.BOLD}{C.B}{'='*56}{C.E}")
    print(f"{C.BOLD}{C.G}   🎉 可视化答题完成！{C.E}")
    print(f"{C.BOLD}{C.B}{'='*56}{C.E}")
    print(f"   {C.BOLD}成绩单内容:{C.E}")
    for line in result_text.split("\n"):
        if line.strip():
            print(f"   {line.strip()}")
    print(f"{C.BOLD}{C.B}{'='*56}{C.E}\n")

if __name__ == "__main__":
    main()
