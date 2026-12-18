#!/usr/bin/env python3
"""
Get a drawing ready for a Sightings card (prompts: art/sightings/FULL-ART.md).

  python3 scripts/prep-card-art.py <drawing.png|jpg> <card-id>           a spot drawing
  python3 scripts/prep-card-art.py <drawing.png|jpg> <card-id> --scene   a full-art scene
  python3 scripts/prep-card-art.py <drawing.png|jpg> <haunt> --haunt      a Haunt's picture
      (woods, high, water, park, graves, ruins, bridge or library)
  python3 scripts/prep-card-art.py <drawing.png|jpg> lobby --lobby        the game card's backdrop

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
FLAGS = {"--scene", "--haunt", "--lobby", "--top"}
_raw = sys.argv[1:]
args = [a for i, a in enumerate(_raw) if a not in FLAGS and not (i > 0 and _raw[i - 1] == "--top")]
scene = "--scene" in sys.argv[1:]
haunt = "--haunt" in sys.argv[1:]
lobby = "--lobby" in sys.argv[1:]
if len(args) != 2:
    sys.exit(__doc__)
src, cid = Path(args[0]), args[1]
HAUNT_IDS = ["woods", "high", "water", "park", "graves", "ruins", "bridge", "library"]
if haunt and cid not in HAUNT_IDS:
    sys.exit(f"Not a Haunt: {cid!r} (one of {', '.join(HAUNT_IDS)})")
if not haunt and not lobby:
    cards = "".join(f.read_text() for f in sorted((ROOT / "src/lib/sightings").glob("cards*.ts")))
    if f'"{cid}"' not in cards:
        sys.exit(f"Not a card id: {cid!r} (see src/lib/sightings/cards.ts)")

img = Image.open(src).convert("RGB")
dest = ROOT / "public/sightings-art"
dest.mkdir(parents=True, exist_ok=True)


def crop_to(im, ratio):
    w, h = im.size
    if w / h > ratio:
        nw = int(h * ratio)
        return im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    nh = int(w / ratio)
    return im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))


if haunt or lobby:
    # A Haunt: the picture on its card and its plaque at the table (7 x 5). The lobby: wide (2 x 1).
    size = (700, 500) if haunt else (1200, 600)
    out_path = dest / (f"haunt-{cid}.webp" if haunt else "lobby.webp")
    crop_to(img, size[0] / size[1]).resize(size, Image.LANCZOS).save(out_path, "WEBP", quality=84, method=6)
elif scene:
    # The picture window: 87 × 55 on a cryptid card, 87 × 66 on the others. Cryptid shape, so it
    # covers both (the others crop a little off the sides).
    ratio = 87 / 55
    w, h = img.size
    if w / h > ratio:
        nw = int(h * ratio)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w / ratio)
        # --top 0.2 keeps the band nearer the top (0 = the very top, 1 = the bottom; 0.5 = the middle),
        # for a tall picture whose creature's head would be cut off by the middle band.
        top = float(sys.argv[sys.argv.index("--top") + 1]) if "--top" in sys.argv else 0.5
        y = int((h - nh) * min(1.0, max(0.0, top)))
        img = img.crop((0, y, w, y + nh))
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
key = "haunt" if haunt else "lobby" if lobby else "scene" if scene else "spot"
drawn.setdefault(key, [])
if cid not in drawn[key]:
    drawn[key] = sorted(drawn[key] + [cid])
    listed.write_text(json.dumps(drawn, indent=2) + "\n")
    print(f"added {cid} to drawn.json ({key})")
