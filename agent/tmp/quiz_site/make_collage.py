# -*- coding: utf-8 -*-
"""把答题过程截图合成一张拼图"""
import os
from PIL import Image, ImageDraw, ImageFont

SHOT_DIR = "/tmp/quiz_shots"
OUT = "/tmp/quiz_process_collage.png"

shots = sorted([f for f in os.listdir(SHOT_DIR) if f.endswith(".png")])
# 选取关键帧：登录页、登录后、每题作答、成绩页
key_shots = [s for s in shots if any(k in s for k in
             ["login_page", "after_login", "q1_", "q2_", "q3_", "q4_",
              "q5_", "q6_", "q7_", "q8_", "result"])]

cols = 4
thumb_w = 320
thumb_h = 256
pad = 12
label_h = 26

rows = (len(key_shots) + cols - 1) // cols
W = cols * thumb_w + (cols + 1) * pad
H = rows * (thumb_h + label_h) + (rows + 1) * pad + 50

canvas = Image.new("RGB", (W, H), (30, 41, 59))
draw = ImageDraw.Draw(canvas)

# 标题
try:
    font_title = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 13)
except Exception:
    font_title = ImageFont.load_default()
    font = ImageFont.load_default()

draw.text((pad, 14), "QuizMaster Auto-Answer Process", fill=(96, 165, 250), font=font_title)

for i, name in enumerate(key_shots):
    r, c = divmod(i, cols)
    x = pad + c * (thumb_w + pad)
    y = 50 + pad + r * (thumb_h + label_h + pad)
    img = Image.open(os.path.join(SHOT_DIR, name)).convert("RGB")
    img.thumbnail((thumb_w, thumb_h))
    canvas.paste(img, (x, y))
    # 标签
    label = name.split("_", 1)[1].replace(".png", "")
    draw.text((x + 4, y + thumb_h + 4), f"{i+1}. {label}", fill=(148, 163, 184), font=font)

canvas.save(OUT)
print(f"✅ 拼图已保存: {OUT} ({canvas.size[0]}x{canvas.size[1]})")
