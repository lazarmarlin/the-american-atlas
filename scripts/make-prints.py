#!/usr/bin/env python3
"""Cryptid Hunt's track prints (art/prints/*.png: top-down, transparent, toes up) → small webps that
ship inside the app (public/hunt-prints/<name>.webp). Used for the trail of tracks that leads to a
creature in the camera (src/lib/hunt-prints.ts). Kept square, so a print's size is its box."""
from pathlib import Path
from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art" / "prints"
OUT = ROOT / "public" / "hunt-prints"
OUT.mkdir(parents=True, exist_ok=True)

total = 0
for src in sorted(SRC.glob("*.png")):
    im = Image.open(src).convert("RGBA")
    # A touch darker, so a print reads as pressed into the ground rather than lying on it.
    rgb = ImageEnhance.Brightness(im.convert("RGB")).enhance(0.72)
    rgb.putalpha(im.getchannel("A"))
    rgb.thumbnail((256, 256), Image.LANCZOS)
    dest = OUT / f"{src.stem}.webp"
    rgb.save(dest, "WEBP", quality=82, method=6)
    total += dest.stat().st_size
print(f"{len(list(OUT.glob('*.webp')))} prints, {total // 1024} KB")
