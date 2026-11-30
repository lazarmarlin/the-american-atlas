#!/usr/bin/env python3
"""Cryptid Hunt's store plates (art/stores/*.jpg) → small webps that ship inside the app
(public/hunt-stores/<name>.webp), and the list of them (src/lib/store-plates.ts).

The pickup pop-up shows the plate for the kind of place you're picking up at."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art" / "stores"
OUT = ROOT / "public" / "hunt-stores"
OUT.mkdir(parents=True, exist_ok=True)

names = []
total = 0
for src in sorted(SRC.glob("*.jpg")):
    im = Image.open(src).convert("RGB")
    im.thumbnail((880, 880), Image.LANCZOS)
    dest = OUT / f"{src.stem}.webp"
    im.save(dest, "WEBP", quality=72, method=6)
    total += dest.stat().st_size
    names.append(src.stem)

lines = ",\n".join(f'  "{n}"' for n in names)
(ROOT / "src" / "lib" / "store-plates.ts").write_text(
    "/** Store plates that ship inside the app (public/hunt-stores/<name>.webp): scripts/make-store-plates.py. */\n"
    f"export const STORE_PLATES = new Set([\n{lines},\n]);\n"
)
print(f"{len(names)} plates, {total // 1024} KB")
