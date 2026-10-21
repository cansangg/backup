# -*- coding: utf-8 -*-
"""把 webm 转成 mp4 和 gif（使用系统完整版 ffmpeg）"""
import os
import subprocess
import shutil

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output")
WEBM = os.path.join(OUT_DIR, "quiz_answer_process.webm")
MP4 = os.path.join(OUT_DIR, "quiz_answer_process.mp4")
GIF = os.path.join(OUT_DIR, "quiz_answer_process.gif")

def find_ffmpeg():
    """优先用系统 ffmpeg（支持 libx264），否则回退 playwright 版"""
    sys_ff = shutil.which("ffmpeg")
    if sys_ff:
        # 检查是否支持 libx264
        try:
            out = subprocess.run([sys_ff, "-encoders"], capture_output=True, text=True).stdout
            if "libx264" in out:
                return sys_ff
        except Exception:
            pass
    return None

def main():
    ff = find_ffmpeg()
    if not ff:
        print("❌ 未找到支持 libx264 的 ffmpeg，请先安装: sudo apt-get install -y ffmpeg")
        return
    print(f"✅ 使用 ffmpeg: {ff}")

    if not os.path.exists(WEBM):
        print(f"❌ 找不到源视频: {WEBM}")
        return

    # 1. webm -> mp4 (H.264)
    print("[1] 转换 mp4 (H.264)...")
    subprocess.run([
        ff, "-i", WEBM, "-c:v", "libx264", "-preset", "ultrafast",
        "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        "-y", MP4
    ], capture_output=True)
    if os.path.exists(MP4):
        print(f"    ✅ {MP4} ({os.path.getsize(MP4)/1024:.0f} KB)")

    # 2. webm -> gif (调色板优化)
    print("[2] 生成 GIF 动图...")
    palette = "/tmp/_palette.png"
    subprocess.run([
        ff, "-i", WEBM, "-vf", "fps=8,scale=640:-1:flags=lanczos,palettegen",
        "-y", palette
    ], capture_output=True)
    subprocess.run([
        ff, "-i", WEBM, "-i", palette,
        "-lavfi", "fps=8,scale=640:-1:flags=lanczos[x];[x][1:v]paletteuse",
        "-y", GIF
    ], capture_output=True)
    if os.path.exists(GIF):
        print(f"    ✅ {GIF} ({os.path.getsize(GIF)/1024:.0f} KB)")

    print("\n🎉 转换完成！")

if __name__ == "__main__":
    main()
