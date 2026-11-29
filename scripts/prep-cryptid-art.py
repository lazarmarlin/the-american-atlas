#!/usr/bin/env python3
"""
Get a creature drawing ready for Cryptid Hunt.

  python3 scripts/prep-cryptid-art.py <drawing.png|jpg> <creature-id>

Cuts the paper away (flood fill from the edges, so pale areas inside the outlines stay), trims to
the creature, centers it on a square, and writes two WebP files with see-through backgrounds:

  art/cryptids/<id>.webp     512 px, for the creature page and the catch card
  art/cryptids/<id>-t.webp   160 px, for the field guide grid

and then the creature's "???" outline, which ships inside the app (scripts/make-cryptid-outlines.py).

The app shows them on a paper-colored card. On deploy, scripts/sync-cryptid-art.mjs puts new or
changed ones on Cloudflare R2, and phones keep a copy once they've loaded one.
"""
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

if len(sys.argv) != 3:
    sys.exit(__doc__)
src, cid = Path(sys.argv[1]), sys.argv[2]
if not cid.replace("-", "").isalnum() or cid != cid.lower():
    sys.exit(f"Not a creature id: {cid!r} (see src/lib/cryptid-catalog.ts)")

img = Image.open(src).convert("RGB")
# Work at a manageable size; the output is 512 px anyway.
img.thumbnail((1400, 1400), Image.LANCZOS)
rgb = np.asarray(img).astype(np.int16)
h, w, _ = rgb.shape

# The paper: the median color of the outer border.
border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
paper = np.median(border, axis=0)
dist = np.sqrt(((rgb - paper) ** 2).sum(axis=2))
LOOSE = 38  # still paper (grain, faint shading)

# Flood fill the paper from every edge pixel.
bg = np.zeros((h, w), dtype=bool)
q = deque()
for x in range(w):
    for y in (0, h - 1):
        if dist[y, x] < LOOSE and not bg[y, x]:
            bg[y, x] = True
            q.append((y, x))
for y in range(h):
    for x in (0, w - 1):
        if dist[y, x] < LOOSE and not bg[y, x]:
            bg[y, x] = True
            q.append((y, x))
while q:
    y, x = q.popleft()
    for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
        if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and dist[ny, nx] < LOOSE:
            bg[ny, nx] = True
            q.append((ny, nx))

# Soft edge: alpha fades over a pixel or two, and paper-ish pixels at the edge go partly clear.
alpha = np.where(bg, 0, 255).astype(np.uint8)
mask = Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(1.1))
alpha = np.minimum(np.asarray(mask), np.where(bg, 0, 255)).astype(np.float32)
edge = (alpha > 0) & (alpha < 255)
alpha[edge] = np.minimum(alpha[edge], np.clip(dist[edge] / LOOSE, 0, 1) * 255 + 40)
alpha = alpha.astype(np.uint8)

out = Image.fromarray(np.dstack([np.asarray(img), alpha]).astype(np.uint8), "RGBA")
box = out.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
if not box:
    sys.exit("Couldn't find the creature on the paper.")
out = out.crop(box)

# Center on a square with a little room around it.
side = int(max(out.size) * 1.08)
square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
square.paste(out, ((side - out.width) // 2, (side - out.height) // 2))

dest = Path(__file__).resolve().parent.parent / "art" / "cryptids"
dest.mkdir(parents=True, exist_ok=True)
for name, size, quality in ((f"{cid}.webp", 512, 82), (f"{cid}-t.webp", 160, 80)):
    square.resize((size, size), Image.LANCZOS).save(dest / name, "WEBP", quality=quality, method=6)
    print(f"art/cryptids/{name}  {(dest / name).stat().st_size // 1024} KB")

# The outline that ships inside the app.
import subprocess

subprocess.run([sys.executable, str(Path(__file__).resolve().parent / "make-cryptid-outlines.py")], check=True)
