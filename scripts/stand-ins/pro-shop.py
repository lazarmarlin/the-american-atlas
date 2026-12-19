"""Stand-in art for the Squatchmaster Pro Shop (outside and inside), ink and wash on cream, until the painted art."""
import math, random, sys
import cairocffi as cairo
from PIL import Image, ImageFilter
import numpy as np

INK = (0.165, 0.149, 0.125)
CREAM = (0.961, 0.933, 0.871)
SAGE = (0.49, 0.56, 0.48)
GILT = (0.79, 0.65, 0.29)
GLASS = (0.78, 0.84, 0.85)
RED = (0.54, 0.23, 0.18)
random.seed(7)

def wobble(ctx, pts, close=True, j=0.6):
    ctx.move_to(pts[0][0] + random.uniform(-j, j), pts[0][1] + random.uniform(-j, j))
    for x, y in pts[1:]:
        ctx.line_to(x + random.uniform(-j, j), y + random.uniform(-j, j))
    if close: ctx.close_path()

def poly(ctx, pts, fill=None, alpha=1, stroke=INK, lw=1.6):
    wobble(ctx, pts)
    if fill:
        ctx.set_source_rgba(*fill, alpha); ctx.fill_preserve()
    ctx.set_source_rgb(*stroke); ctx.set_line_width(lw); ctx.stroke()

def hatch(ctx, pts, step=5, ang=0.9, alpha=0.18):
    ctx.save(); wobble(ctx, pts, j=0); ctx.clip()
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    x0, x1, y0, y1 = min(xs) - 200, max(xs) + 200, min(ys), max(ys)
    ctx.set_source_rgba(*INK, alpha); ctx.set_line_width(0.7)
    x = x0
    while x < x1:
        ctx.move_to(x, y1); ctx.line_to(x + (y1 - y0) * ang, y0); x += step
    ctx.stroke(); ctx.restore()

def iso(ox, oy, s):
    """x to the right-down, y to the left-down, z up."""
    return lambda x, y, z=0: (ox + (x - y) * s * 0.866, oy + (x + y) * s * 0.5 - z * s)

# ---------- Outside: 420 x 400, transparent.
W, H = 840, 800  # drawn at 2x
surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); ctx = cairo.Context(surf)
P = iso(W * 0.5, H * 0.36, 2.3)
L, D, HT = 120, 80, 70
# ground pad
poly(ctx, [P(-20, -16), P(L + 20, -16), P(L + 20, D + 26), P(-20, D + 26)], fill=(0.85, 0.82, 0.74), alpha=0.7, lw=1.2)
hatch(ctx, [P(-20, -16), P(L + 20, -16), P(L + 20, D + 26), P(-20, D + 26)], step=9, alpha=0.08)
# walls: right face (front, along x at y=D) and left face (side, along y at x=0)... front faces the viewer at y = D
front = [P(0, D), P(L, D), P(L, D, HT), P(0, D, HT)]
side = [P(L, 0), P(L, D), P(L, D, HT), P(L, 0, HT)]
poly(ctx, side, fill=(0.86, 0.86, 0.82)); hatch(ctx, side, step=4, alpha=0.22)
poly(ctx, front, fill=(0.93, 0.92, 0.88))
# glass storefront: three tall panes on the front
for i in range(3):
    a, b = 10 + i * 34, 10 + i * 34 + 30
    pane = [P(a, D, 6), P(b, D, 6), P(b, D, 48), P(a, D, 48)]
    poly(ctx, pane, fill=GLASS, alpha=0.85, stroke=GILT, lw=3)
    # reflections
    ctx.set_source_rgba(1, 1, 1, 0.7); ctx.set_line_width(3)
    x0, y0 = P(a + 6, D, 40); x1, y1 = P(a + 14, D, 18); ctx.move_to(x0, y0); ctx.line_to(x1, y1); ctx.stroke()
    # a lit case inside each pane
    poly(ctx, [P(a + 8, D, 8), P(b - 8, D, 8), P(b - 8, D, 22), P(a + 8, D, 22)], fill=(1, 0.96, 0.84), alpha=0.9, stroke=GILT, lw=1.2)
# door in the middle pane: gilt handle
hx, hy = P(61, D, 26); ctx.set_source_rgb(*GILT); ctx.arc(hx, hy, 4, 0, 6.3); ctx.fill()
# roof
roof = [P(-2, -2, HT), P(L + 2, -2, HT), P(L + 2, D + 1, HT), P(-2, D + 1, HT)]
poly(ctx, roof, fill=(0.72, 0.72, 0.68), lw=1.6); hatch(ctx, roof, step=6, alpha=0.1)
# gilt band and the sign board on top
band = [P(-2, D + 1, HT), P(L + 2, D + 1, HT), P(L + 2, D + 1, HT + 6), P(-2, D + 1, HT + 6)]
poly(ctx, band, fill=GILT, lw=1.4)
sign = [P(18, D + 2, HT + 6), P(L - 18, D + 2, HT + 6), P(L - 18, D + 2, HT + 30), P(18, D + 2, HT + 30)]
poly(ctx, sign, fill=(0.12, 0.14, 0.16), lw=2)
inner = [P(24, D + 2, HT + 11), P(L - 24, D + 2, HT + 11), P(L - 24, D + 2, HT + 25), P(24, D + 2, HT + 25)]
poly(ctx, inner, stroke=GILT, lw=2)
# spotlight on a pole, light cone onto the sign
bx, by = P(L + 8, D + 14); tx, ty = P(L + 8, D + 14, HT + 40)
ctx.set_source_rgb(*INK); ctx.set_line_width(3); ctx.move_to(bx, by); ctx.line_to(tx, ty); ctx.stroke()
ctx.arc(tx, ty, 7, 0, 6.3); ctx.fill()
sx, sy = P(L / 2, D + 2, HT + 18)
cone = cairo.LinearGradient(tx, ty, sx, sy); cone.add_color_stop_rgba(0, 1, 0.95, 0.75, 0.6); cone.add_color_stop_rgba(1, 1, 0.95, 0.75, 0)
ctx.set_source(cone); ctx.move_to(tx, ty); ctx.line_to(*P(20, D + 2, HT + 34)); ctx.line_to(*P(L - 20, D + 2, HT + 4)); ctx.close_path(); ctx.fill()
# two shrubs in planters by the door
for x in (4, L - 4):
    cx, cy = P(x, D + 12)
    ctx.set_source_rgba(*SAGE, 0.85)
    for k in range(7):
        ctx.arc(cx + random.uniform(-12, 12), cy - 14 + random.uniform(-10, 6), random.uniform(7, 11), 0, 6.3); ctx.fill()
    poly(ctx, [(cx - 12, cy - 4), (cx + 12, cy - 4), (cx + 10, cy + 10), (cx - 10, cy + 10)], fill=(0.3, 0.3, 0.3), lw=1.4)
# a red carpet runner
poly(ctx, [P(48, D), P(74, D), P(74, D + 22), P(48, D + 22)], fill=RED, alpha=0.85, lw=1.2)
surf.write_to_png("/home/claude/stand-ins/out.png")
im = Image.open("/home/claude/stand-ins/out.png").convert("RGBA")
im = im.crop(im.getbbox())
w, h = im.size; im = im.resize((420, round(h * 420 / w)), Image.LANCZOS)
im.save(sys.argv[1] + "/proshop-outside.webp", "WEBP", quality=85)

# ---------- Inside: 1040 x 693, the room.
W, H = 2080, 1386
surf = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H); ctx = cairo.Context(surf)
ctx.set_source_rgb(*CREAM); ctx.paint()
P = iso(989, 520, 5.9)
R, DD, WH = 150, 130, 80
floor = [P(0, 0), P(R, 0), P(R, DD), P(0, DD)]
poly(ctx, floor, fill=(0.88, 0.86, 0.8), lw=2.4)
# polished floor tiles
ctx.set_source_rgba(*INK, 0.18); ctx.set_line_width(1.2)
for i in range(1, 10):
    ctx.move_to(*P(i * R / 10, 0)); ctx.line_to(*P(i * R / 10, DD)); ctx.move_to(*P(0, i * DD / 10)); ctx.line_to(*P(R, i * DD / 10))
ctx.stroke()
backL = [P(0, 0), P(0, DD), P(0, DD, WH), P(0, 0, WH)]
backR = [P(0, 0), P(R, 0), P(R, 0, WH), P(0, 0, WH)]
poly(ctx, backL, fill=(0.9, 0.9, 0.86), lw=2.4); hatch(ctx, backL, step=7, alpha=0.12)
poly(ctx, backR, fill=(0.95, 0.94, 0.9), lw=2.4)
# gilt rail along the walls
for a, b in ((P(0, 0, 52), P(0, DD, 52)), (P(0, 0, 52), P(R, 0, 52))):
    ctx.set_source_rgb(*GILT); ctx.set_line_width(5); ctx.move_to(*a); ctx.line_to(*b); ctx.stroke()
# spot lamps hanging from the top of the back wall
for x in (30, 75, 120):
    lx, ly = P(x, 0, WH - 2); ctx.set_source_rgb(*INK); ctx.arc(lx, ly + 18, 9, 0, 6.3); ctx.fill()
    ctx.set_line_width(2); ctx.move_to(lx, ly); ctx.line_to(lx, ly + 10); ctx.stroke()

def case(x, y, w=26, d=18, h=22, base=12):
    # plinth
    poly(ctx, [P(x, y + d), P(x + w, y + d), P(x + w, y + d, base), P(x, y + d, base)], fill=(0.2, 0.17, 0.12), lw=2)
    poly(ctx, [P(x + w, y), P(x + w, y + d), P(x + w, y + d, base), P(x + w, y, base)], fill=(0.14, 0.12, 0.09), lw=2)
    # glass box
    poly(ctx, [P(x + w, y, base), P(x + w, y + d, base), P(x + w, y + d, base + h), P(x + w, y, base + h)], fill=GLASS, alpha=0.6, stroke=GILT, lw=2.6)
    poly(ctx, [P(x, y + d, base), P(x + w, y + d, base), P(x + w, y + d, base + h), P(x, y + d, base + h)], fill=GLASS, alpha=0.5, stroke=GILT, lw=2.6)
    poly(ctx, [P(x, y, base + h), P(x + w, y, base + h), P(x + w, y + d, base + h), P(x, y + d, base + h)], fill=(1, 1, 1), alpha=0.5, stroke=GILT, lw=2.6)
    # the thing inside, and the light on it
    cx, cy = P(x + w / 2, y + d / 2, base + 6)
    glow = cairo.RadialGradient(cx, cy - 10, 2, cx, cy - 10, 60); glow.add_color_stop_rgba(0, 1, 0.95, 0.75, 0.75); glow.add_color_stop_rgba(1, 1, 0.95, 0.75, 0)
    ctx.set_source(glow); ctx.arc(cx, cy - 10, 60, 0, 6.3); ctx.fill()
    ctx.set_source_rgb(*INK)
    ctx.rectangle(cx - 16, cy - 14, 32, 16); ctx.fill()
    ctx.arc(cx - 9, cy - 6, 6, 0, 6.3); ctx.arc(cx + 9, cy - 6, 6, 0, 6.3); ctx.set_source_rgb(*SAGE); ctx.fill()
    # shine stripe
    ctx.set_source_rgba(1, 1, 1, 0.8); ctx.set_line_width(4)
    a, b = P(x + 4, y + d, base + h - 4), P(x + 10, y + d, base + 4); ctx.move_to(*a); ctx.line_to(*b); ctx.stroke()

for (x, y) in ((14, 40), (14, 82), (52, 100)):
    case(x, y)
# the spotlight case in the middle, taller
case(70, 52, w=30, d=22, h=30, base=14)
# Brock's counter at the back right: dark wood with gilt top, register and a little sign stand
cx0, cy0 = 96, 10
poly(ctx, [P(cx0, cy0 + 22), P(cx0 + 46, cy0 + 22), P(cx0 + 46, cy0 + 22, 22), P(cx0, cy0 + 22, 22)], fill=(0.24, 0.19, 0.13), lw=2.4)
poly(ctx, [P(cx0 + 46, cy0), P(cx0 + 46, cy0 + 22), P(cx0 + 46, cy0 + 22, 22), P(cx0 + 46, cy0, 22)], fill=(0.17, 0.13, 0.09), lw=2.4)
poly(ctx, [P(cx0, cy0, 22), P(cx0 + 46, cy0, 22), P(cx0 + 46, cy0 + 22, 22), P(cx0, cy0 + 22, 22)], fill=GILT, lw=2.4)
rx, ry = P(cx0 + 30, cy0 + 10, 22)
poly(ctx, [(rx - 26, ry), (rx + 26, ry), (rx + 20, ry - 34), (rx - 20, ry - 34)], fill=(0.2, 0.2, 0.2), lw=2)
poly(ctx, [(rx - 14, ry - 30), (rx + 14, ry - 30), (rx + 14, ry - 44), (rx - 14, ry - 44)], fill=(0.9, 0.85, 0.6), lw=1.6)
# a red rug in front of the spotlight case
poly(ctx, [P(60, 86), P(110, 86), P(110, 120), P(60, 120)], fill=RED, alpha=0.75, lw=2)
# framed posters on the back wall (no text): a silhouette under a spotlight
for x in (20, 55):
    fr = [P(x, 0, 34), P(x + 24, 0, 34), P(x + 24, 0, 66), P(x, 0, 66)]
    poly(ctx, fr, fill=(0.12, 0.14, 0.16), stroke=GILT, lw=3)
    mx, my = P(x + 12, 0, 46); ctx.set_source_rgb(*SAGE); ctx.arc(mx, my - 16, 12, 0, 6.3); ctx.fill(); ctx.rectangle(mx - 12, my - 6, 24, 30); ctx.fill()
# soft vignette
surf.write_to_png("/home/claude/stand-ins/in.png")
im = Image.open("/home/claude/stand-ins/in.png").convert("RGB").resize((1040, 693), Image.LANCZOS)
im.save(sys.argv[1] + "/proshop.webp", "WEBP", quality=82)
print("ok")
