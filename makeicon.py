# Draws the Snowfall app icon and builds icons/snowfall.icns (macOS only)
import math, os, shutil, subprocess
from PIL import Image, ImageDraw, ImageFilter

os.makedirs("icons", exist_ok=True)
S = 2048                      # draw big, shrink at the end for smooth edges
canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
box = int(S * 824 / 1024)     # macOS icon size inside the canvas
off = (S - box) // 2
radius = int(box * 0.225)

# soft shadow
shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ImageDraw.Draw(shadow).rounded_rectangle(
    [off, off + 24, off + box, off + box + 24], radius=radius, fill=(0, 0, 0, 110))
canvas = Image.alpha_composite(canvas, shadow.filter(ImageFilter.GaussianBlur(24)))

# dark green background
bg = Image.new("RGBA", (box, box))
d = ImageDraw.Draw(bg)
for y in range(box):
    t = y / box
    d.line([(0, y), (box, y)], fill=(int(20 - 12 * t), int(52 - 32 * t), int(46 - 27 * t), 255))
mask = Image.new("L", (box, box), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, box - 1, box - 1], radius=radius, fill=255)
body = Image.new("RGBA", (box, box), (0, 0, 0, 0))
body.paste(bg, (0, 0), mask)

# snowflake
flake = Image.new("RGBA", (box, box), (0, 0, 0, 0))
f = ImageDraw.Draw(flake)
cx = cy = box / 2
R, w = box * 0.33, int(box * 0.028)
white, gold = (246, 243, 237, 255), (233, 194, 123, 255)

def dot(x, y, r):
    f.ellipse([x - r, y - r, x + r, y + r], fill=white)

for k in range(6):
    a = math.pi / 2 + k * math.pi / 3
    x2, y2 = cx + R * math.cos(a), cy - R * math.sin(a)
    f.line([(cx, cy), (x2, y2)], fill=white, width=w)
    dot(x2, y2, w * 0.5)
    for pos, length in [(0.45, 0.30), (0.72, 0.22)]:
        bx, by = cx + R * pos * math.cos(a), cy - R * pos * math.sin(a)
        for side in (-1, 1):
            b = a + side * math.pi / 3.2
            ex, ey = bx + R * length * math.cos(b), by - R * length * math.sin(b)
            f.line([(bx, by), (ex, ey)], fill=white, width=int(w * 0.85))
            dot(ex, ey, w * 0.42)
f.ellipse([cx - w * 1.7, cy - w * 1.7, cx + w * 1.7, cy + w * 1.7], fill=gold)

glow = flake.filter(ImageFilter.GaussianBlur(box * 0.018))
body = Image.alpha_composite(body, Image.composite(glow, Image.new("RGBA", (box, box)), mask))
body = Image.alpha_composite(body, flake)
canvas.alpha_composite(body, (off, off))

icon = canvas.resize((1024, 1024), Image.LANCZOS)
icon.save("icons/snowfall-1024.png")

# build the .icns with macOS's built-in tools
iconset = "icons/snowfall.iconset"
shutil.rmtree(iconset, ignore_errors=True)
os.makedirs(iconset)
for s in [16, 32, 128, 256, 512]:
    icon.resize((s, s), Image.LANCZOS).save(f"{iconset}/icon_{s}x{s}.png")
    icon.resize((s * 2, s * 2), Image.LANCZOS).save(f"{iconset}/icon_{s}x{s}@2x.png")
subprocess.run(["iconutil", "-c", "icns", iconset, "-o", "icons/snowfall.icns"], check=True)
shutil.rmtree(iconset)
print("Done: icons/snowfall.icns")