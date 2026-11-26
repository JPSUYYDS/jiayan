# -*- coding: utf-8 -*-
# 生成家宴菜谱 tabBar 图标：3 个 tab x 2 态，81x81 PNG 透明底
from PIL import Image, ImageDraw
import os

S = 324          # 4x 超采样画布
OUT = 81         # 输出尺寸
W = 24           # 线宽（约等于 81px 下的 6px）
GRAY = (167, 156, 144, 255)   # A79C90
ORANGE = (226, 84, 44, 255)   # E2542C

outdir = r"C:\Users\11978\WorkBuddy\jiayan\jiayan\images\tabbar"
os.makedirs(outdir, exist_ok=True)

def canvas():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)

def save(img, name):
    img = img.resize((OUT, OUT), Image.LANCZOS)
    img.save(os.path.join(outdir, name))
    print("saved", name)

def rounded_line(d, pts, color, w=W):
    d.line(pts, fill=color, width=w, joint="curve")
    r = w // 2
    for p in (pts[0], pts[-1]):
        d.ellipse([p[0]-r, p[1]-r, p[0]+r, p[1]+r], fill=color)

# ---- 菜谱：书本（书脊 + 文字线）----
def book(color):
    img, d = canvas()
    d.rounded_rectangle([56, 64, 268, 260], radius=28, outline=color, width=W)
    d.line([118, 64, 118, 260], fill=color, width=W)
    d.line([152, 130, 232, 130], fill=color, width=18)
    d.line([152, 176, 232, 176], fill=color, width=18)
    return img

# ---- 记录：清单（剪贴板 + 三条目）----
def list_icon(color):
    img, d = canvas()
    d.rounded_rectangle([64, 76, 260, 268], radius=26, outline=color, width=W)
    d.rounded_rectangle([122, 48, 202, 104], radius=16, fill=color)
    d.line([108, 152, 216, 152], fill=color, width=18)
    d.line([108, 192, 216, 192], fill=color, width=18)
    d.line([108, 232, 176, 232], fill=color, width=18)
    return img

# ---- 我的：人形（头 + 肩）----
def me(color):
    img, d = canvas()
    d.ellipse([118, 58, 206, 146], outline=color, width=W)
    d.arc([62, 168, 262, 368], start=180, end=360, fill=color, width=W)
    return img

for name, fn in [("book", book), ("list", list_icon), ("me", me)]:
    save(fn(GRAY), name + ".png")
    save(fn(ORANGE), name + "-active.png")

# 拼一张预览图（白底，两行：普通态 / 选中态）
prev = Image.new("RGBA", (OUT * 3 + 80, OUT * 2 + 60), (251, 247, 243, 255))
names = ["book", "list", "me"]
for i, n in enumerate(names):
    a = Image.open(os.path.join(outdir, n + ".png"))
    b = Image.open(os.path.join(outdir, n + "-active.png"))
    prev.paste(a, (30 + i * (OUT + 10), 20), a)
    prev.paste(b, (30 + i * (OUT + 10), OUT + 40), b)
prev.save(os.path.join(outdir, "_preview.png"))
print("preview saved")
