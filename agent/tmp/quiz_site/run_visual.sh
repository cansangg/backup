#!/bin/bash
# QuizMaster 可视化答题一键演示
# 用法: bash run_visual.sh
set -e
cd "$(dirname "$0")"

echo "================================================"
echo "  🎬 QuizMaster 可视化自动答题演示"
echo "================================================"

# 1. 确保答题网站运行
if ! curl -s http://127.0.0.1:5000/api/questions > /dev/null 2>&1; then
    echo "[启动] 正在启动答题网站..."
    nohup python3 app.py > /tmp/quiz.log 2>&1 &
    sleep 3
fi
echo "[启动] 答题网站运行中: http://127.0.0.1:5000"

# 2. 运行可视化答题
echo ""
python3 visual_answer.py

# 3. 生成拼图
echo ""
python3 make_collage.py

# 4. 整理输出
mkdir -p output
cp /tmp/quiz_process_collage.png output/ 2>/dev/null || true
cp /tmp/quiz_answer_process.webm output/ 2>/dev/null || true
rm -rf output/screenshots
cp -r /tmp/quiz_shots output/screenshots 2>/dev/null || true

# 5. 转换视频格式 (mp4 + gif)
echo ""
python3 convert_video.py

echo ""
echo "================================================"
echo "  ✅ 完成！输出文件位于 output/ 目录:"
echo "     - quiz_answer_process.mp4   (H.264 视频，通用格式)"
echo "     - quiz_answer_process.gif   (GIF 动图，可直接预览)"
echo "     - quiz_answer_process.webm  (原始录屏)"
echo "     - quiz_process_collage.png  (过程拼图)"
echo "     - screenshots/              (14张过程截图)"
echo "================================================"
