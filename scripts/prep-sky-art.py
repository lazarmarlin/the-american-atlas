#!/usr/bin/env python3
"""
The sky reactions' painted pieces (sky-reaction.tsx): from JPEGs with a fake transparency
checkerboard drawn in, to real transparent webps in public/sky-art/ (and PNGs kept in art/sky/).

  python3 scripts/prep-sky-art.py earth.jpg:sky-earth:circle:519,492,372 saturn.jpg:sky-saturn:flood ...

Ways to cut: flood (the light, colorless checkerboard reachable from the edges), circle:cx,cy,r
(a round thing: a hard circle, its glow drawn by the page instead), dark (a silhouette: alpha from
how dark it is), sat (something soft and colorful, like a galaxy: alpha from how colorful it is).
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, "scripts")
import importlib.util
spec = importlib.util.spec_from_file_location("room", "scripts/prep-room-art.py")
room = importlib.util.module_from_spec(spec)
sys.argv, args = sys.argv[:1], sys.argv[1:]
spec.loader.exec_module(room)

def cut(path, how):
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(np.float32)
    if how.startswith("flood"):
        out = room.cut(path)
        opts = how.split(":")[1:]
        al = np.asarray(out.getchannel("A")).astype(np.float32)
        for o in opts:
            if o == "solid":
                # Shiny metal looks like the checkerboard: fill the holes inside the shape.
                from scipy import ndimage
                m = ndimage.binary_closing(al > 128, iterations=40)
                al = np.maximum(al, ndimage.binary_fill_holes(m) * 255)
            elif o.startswith("ellipse"):
                # A round part (a saucer's disc) filled in whole.
                ex, ey, rx, ry = (float(x) for x in o[7:].split(","))
                Y, X = np.mgrid[: al.shape[0], : al.shape[1]]
                al = np.maximum(al, np.clip((1 - ((X - ex) / rx) ** 2 - ((Y - ey) / ry) ** 2) * 40, 0, 1) * (Y < ey) * 255)
            elif o.startswith("below"):
                al[int(o[5:]) :, :] = 0
            elif o.startswith("fadetop"):
                n = int(o[7:])
                ramp = np.clip((np.arange(al.shape[0]) - n * 0.3) / (n * 0.7), 0, 1)
                al = al * ramp[:, None]
        out.putalpha(Image.fromarray(al.astype(np.uint8)))
        return out
    if how.startswith("circle"):
        cx, cy, r = (float(x) for x in how.split(":")[1].split(","))
        h, w = a.shape[:2]
        Y, X = np.mgrid[:h, :w]
        d = np.hypot(X - cx, Y - cy)
        alpha = np.clip((r - d) / 2.0, 0, 1) * 255
        out = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
        out.putalpha(Image.fromarray(alpha.astype(np.uint8)))
        return out.crop((int(cx - r - 2), int(cy - r - 2), int(cx + r + 2), int(cy + r + 2)))
    if how == "dark":
        lum = a.mean(2)
        alpha = np.clip((150 - lum) / 70, 0, 1) * 255
        out = Image.new("RGBA", im.size, (14, 9, 16, 0))
        out.putalpha(Image.fromarray(alpha.astype(np.uint8)))
        return out
    if how.startswith("sat"):
        sat = a.max(2) - a.min(2)
        alpha = np.clip((sat - 10) / 45, 0, 1)
        if ":" in how:
            # A bright core (white, so not colorful): solid within this circle.
            cx, cy, r = (float(x) for x in how.split(":")[1].split(","))
            h, w = a.shape[:2]
            Y, X = np.mgrid[:h, :w]
            alpha = np.maximum(alpha, np.clip((r - np.hypot(X - cx, Y - cy)) / (r * 0.5), 0, 1))
        # Undo the white behind the soft edges a little, so they don't go pale.
        rgb = np.clip((a - 255 * (1 - alpha[..., None]) * 0.6) / np.maximum(alpha[..., None], 0.25), 0, 255)
        out = Image.fromarray(rgb.astype(np.uint8)).convert("RGBA")
        out.putalpha(Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)))
        return out
    raise SystemExit(f"unknown way to cut: {how}")

for arg in args:
    src, name, how = arg.split(":", 2)
    out = cut(src, how)
    box = out.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if box:
        out = out.crop(box)
    out.save(f"art/sky/{name}.png")
    small = out.copy()
    small.thumbnail((640, 640), Image.LANCZOS)
    small.save(f"public/sky-art/{name}.webp", "WEBP", quality=84, method=6)
    print(name, small.size)
