#!/usr/bin/env python3
"""
Get a creature drawing ready for Cryptid Hunt.

  python3 scripts/prep-cryptid-art.py <drawing.png|jpg> <creature-id> [--cutout]

Cuts the paper away (flood fill from the edges, so pale areas inside the outlines stay), trims to
the creature, centers it on a square, and writes two WebP files with see-through backgrounds:

  art/cryptids/<id>.webp     512 px, for the creature page and the catch card
  art/cryptids/<id>-t.webp   160 px, for the field guide grid

and then the creature's "???" outline, which ships inside the app (scripts/make-cryptid-outlines.py).

The app shows them on a paper-colored card. On deploy, scripts/sync-cryptid-art.mjs puts new or
changed ones on Cloudflare R2, and phones keep a copy once they've loaded one.

A full plate (a border, scenery, printed titles: nothing a flood fill from the edges can cut away)
is cut out with rembg's background remover instead, then cleaned up: faint bits dropped, and any
loose specks (title text, a scale bar) away from the creature removed. This needs
  pip install "rembg[cpu]"
(it downloads its model, about 180 MB, the first time). --cutout uses it for any drawing.
"""
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

args = [a for a in sys.argv[1:] if a != "--cutout"]
force_cutout = "--cutout" in sys.argv[1:]
if len(args) != 2:
    sys.exit(__doc__)
src, cid = Path(args[0]), args[1]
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

def keep_main(mask: np.ndarray) -> np.ndarray:
    """The creature: the biggest blob, and any others at least 6% its size (a tail, antlers); specks dropped."""
    from scipy import ndimage

    labels, n = ndimage.label(mask)
    if n <= 1:
        return mask
    sizes = ndimage.sum(mask, labels, range(1, n + 1))
    keep = [i + 1 for i, size in enumerate(sizes) if size >= 0.06 * sizes.max()]
    return np.isin(labels, keep)


if force_cutout or bg.mean() < 0.25:
    # Not much plain paper reaches the edges: a full plate. Cut the creature out with rembg.
    try:
        from rembg import new_session, remove
    except ImportError:
        sys.exit('This drawing is a full plate (border, scenery or titles). Install rembg to cut it out: pip install "rembg[cpu]"')
    cut = np.asarray(remove(img, session=new_session("isnet-general-use")).convert("RGBA").getchannel("A")).astype(np.float32)
    solid = keep_main(cut > 110)
    # Keep rembg's soft edge, but only around the creature.
    grown = np.asarray(Image.fromarray((solid * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    alpha = np.where(grown, cut, 0)
    alpha[solid] = np.maximum(alpha[solid], 235)
    alpha = alpha.astype(np.uint8)
else:
    # Soft edge: alpha fades over a pixel or two, and paper-ish pixels at the edge go partly clear.
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    mask = Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(1.1))
    alpha = np.minimum(np.asarray(mask), np.where(bg, 0, 255)).astype(np.float32)
    edge = (alpha > 0) & (alpha < 255)
    alpha[edge] = np.minimum(alpha[edge], np.clip(dist[edge] / LOOSE, 0, 1) * 255 + 40)
    # Loose specks off the creature (a caption, a signature): gone.
    alpha = np.where(keep_main(alpha > 24), alpha, 0).astype(np.uint8)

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
