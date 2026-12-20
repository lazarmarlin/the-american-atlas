#!/usr/bin/env python3
"""
Room furniture art that came as JPEGs with a fake transparency checkerboard drawn in: removes the
checkerboard (the light, colorless pixels reachable from the edges) and saves a real transparent PNG
to art/glyphs/<name>.png. Then run scripts/make-glyphs.py.

  python3 scripts/prep-room-art.py in.jpg:iso-camp-stove [in2.jpg:wall-open-sign ...]
"""
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

def cut(path):
    src = Image.open(path)
    # Already transparent: keep it as it is.
    if src.mode == "RGBA" and src.getchannel("A").getextrema()[0] < 10:
        return src.convert("RGBA")
    im = np.asarray(Image.open(path).convert("RGB")).astype(np.int16)
    h, w, _ = im.shape
    mx, mn = im.max(2), im.min(2)
    # Checkerboard: bright and gray (no color). The art is sepia, so it always has some color.
    bgish = (mn >= 175) & ((mx - mn) <= 14)
    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if bgish[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if bgish[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and bgish[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    # Pockets of checkerboard inside (between chair legs, under a table): big enough gray-bright blobs.
    from scipy import ndimage
    lab, n = ndimage.label(bgish & ~seen)
    if n:
        sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        for i, s in enumerate(sizes, 1):
            if s > 1500: seen |= lab == i
    alpha = np.where(seen, 0, 255).astype(np.uint8)
    a = Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = Image.fromarray(im.astype(np.uint8)).convert("RGBA")
    out.putalpha(a)
    return out

for arg in sys.argv[1:]:
    src, name = arg.rsplit(":", 1)
    cut(src).save(f"art/glyphs/{name}.png")
    print(name)
