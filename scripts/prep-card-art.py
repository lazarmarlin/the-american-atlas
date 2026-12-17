#!/usr/bin/env python3
"""
Get a drawing ready for a Sightings card (prompts: art/sightings/FULL-ART.md).

  python3 scripts/prep-card-art.py <drawing.png|jpg> <card-id>           a spot drawing
  python3 scripts/prep-card-art.py <drawing.png|jpg> <card-id> --scene   a full-art scene

A spot drawing is for Gear, Weather, Hoax and Bait cards (they show a Hunt glyph until then): drawn
on plain paper, the paper is cut away and it's centered on a see-through square,
public/sightings-art/<id>.webp (480 px).

A scene fills the card's whole picture window, background and all (the Legendary full-art
versions). It's cropped from the middle to the window's shape: public/sightings-art/<id>-scene.webp.

Either way the card id goes into src/lib/sightings/drawn.json, which is how the app knows to use it.
Card ids are in src/lib/sightings/cards.ts. Then commit; cards in the app and the PDF pick it up.
"""
import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if a != "--scene"]
scene = "--scene" in sys.argv[1:]
if len(args) != 2:
    sys.exit(__doc__)
src, cid = Path(args[0]), args[1]
cards = (ROOT / "src/lib/sightings/cards.ts").read_text()
if f'"{cid}"' not in cards:
    sys.exit(f"Not a card id: {cid!r} (see src/lib/sightings/cards.ts)")

img = Image.open(src).convert("RGB")
dest = ROOT / "public/sightings-art"
dest.mkdir(parents=True, exist_ok=True)

if scene:
    # The picture window: 87 × 55 on a cryptid card, 87 × 66 on the others. Cryptid shape, so it
    # covers both (the others crop a little off the sides).
    ratio = 87 / 55
    w, h = img.size
    if w / h > ratio:
        nw = int(h * ratio)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w / ratio)
        img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    out_path = dest / f"{cid}-scene.webp"
    img.resize((870, 550), Image.LANCZOS).save(out_path, "WEBP", quality=84, method=6)
else:
    img.thumbnail((1400, 1400), Image.LANCZOS)
    rgb = np.asarray(img).astype(np.int16)
    h, w, _ = rgb.shape
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    paper = np.median(border, axis=0)
    dist = np.sqrt(((rgb - paper) ** 2).sum(axis=2))
    LOOSE = 38
    # Flood fill the paper in from the edges, so pale areas inside the drawing stay.
    bg = np.zeros((h, w), dtype=bool)
    q = deque((y, x) for y in range(h) for x in (0, w - 1)) + deque((y, x) for x in range(w) for y in (0, h - 1))
    q = deque(p for p in q if dist[p] < LOOSE)
    for p in q:
        bg[p] = True
    while q:
        y, x = q.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and dist[ny, nx] < LOOSE:
                bg[ny, nx] = True
                q.append((ny, nx))
    if bg.mean() < 0.25:
        sys.exit("Not much plain paper around this one. Draw it on plain paper, or use --scene for a full picture.")
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    soft = np.asarray(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(1.1)))
    alpha = np.minimum(soft, alpha).astype(np.uint8)
    out = Image.fromarray(np.dstack([np.asarray(img), alpha]).astype(np.uint8), "RGBA")
    box = out.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        sys.exit("Couldn't find the drawing on the paper.")
    out = out.crop(box)
    side = int(max(out.size) * 1.08)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.paste(out, ((side - out.width) // 2, (side - out.height) // 2))
    out_path = dest / f"{cid}.webp"
    square.resize((480, 480), Image.LANCZOS).save(out_path, "WEBP", quality=84, method=6)

print(f"{out_path.relative_to(ROOT)}  {out_path.stat().st_size // 1024} KB")

listed = ROOT / "src/lib/sightings/drawn.json"
drawn = json.loads(listed.read_text())
key = "scene" if scene else "spot"
if cid not in drawn[key]:
    drawn[key] = sorted(drawn[key] + [cid])
    listed.write_text(json.dumps(drawn, indent=2) + "\n")
    print(f"added {cid} to drawn.json ({key})")
