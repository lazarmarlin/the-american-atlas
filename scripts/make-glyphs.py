#!/usr/bin/env python3
"""Cryptid Hunt's naturalist glyphs (art/glyphs/*.png, transparent) → small webps that ship inside
the app (public/hunt-glyphs/<name>.webp), and the list of them (src/lib/glyph-names.ts).
Used in place of emoji wherever there's a glyph for it (components/glyph.tsx)."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art" / "glyphs"
OUT = ROOT / "public" / "hunt-glyphs"
OUT.mkdir(parents=True, exist_ok=True)

import sys
# Optional: only rebuild the glyphs whose names start with these ("iso-"); the list still has them all.
ONLY = sys.argv[1:]
names, total = [], 0
for src in sorted(SRC.glob("*.png")):
    if ONLY and not any(src.stem.startswith(p) for p in ONLY):
        names.append(src.stem)
        continue
    im = Image.open(src).convert("RGBA")
    # Trim the empty margin (keeping a little), so a glyph fills its box.
    box = im.getchannel("A").point(lambda a: 255 if a > 12 else 0).getbbox()
    if box:
        pad = 12
        im = im.crop((max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad)))
        side = max(im.size)
        sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        # Room furniture stands on the floor: its feet at the bottom of the square, not floating mid-way.
        sq.paste(im, ((side - im.width) // 2, side - im.height if src.stem.startswith("iso-") else (side - im.height) // 2))
        im = sq
    im.thumbnail((224, 224), Image.LANCZOS)
    dest = OUT / f"{src.stem}.webp"
    im.save(dest, "WEBP", quality=82, method=6)
    total += dest.stat().st_size
    names.append(src.stem)

lines = ",\n".join(f'  "{n}"' for n in names)
(ROOT / "src" / "lib" / "glyph-names.ts").write_text(
    "/** Naturalist glyphs that ship inside the app (public/hunt-glyphs/<name>.webp): scripts/make-glyphs.py. */\n"
    f"export const GLYPH_NAMES = new Set([\n{lines},\n]);\n"
)
print(f"{len(names)} glyphs, {total // 1024} KB")
