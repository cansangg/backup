#!/bin/bash
# QuizMaster 一键演示脚本
# 用法: bash run.sh
set -e
cd "$(dirname "$0")"

echo "================================================"
echo "  🎯 QuizMaster 自动答题演示"
echo "================================================"

# 1. 启动答题网站（若未运行）
if ! curl -s http://127.0.0.1:5000/api/questions > /dev/null 2>&1; then
    echo "[启动] 正在启动答题网站..."
    nohup python3 app.py > /tmp/quiz.log 2>&1 &
    sleep 3
    echo "[启动] 网站已运行于 http://127.0.0.1:5000"
else
    echo "[启动] 答题网站已在运行"
fi

# 2. 运行自动答题脚本
echo ""
python3 auto_answer.py
