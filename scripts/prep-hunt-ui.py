"""Get the Hunt field-journal UI art ready for the app.
Source: art/sightings/hunt-ui/*.jpg -> public/hunt-ui/*.webp
Some sources have a fake checkerboard 'transparency' baked in; those get keyed out."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SRC = Path("art/sightings/hunt-ui"); OUT = Path("public/hunt-ui"); OUT.mkdir(parents=True, exist_ok=True)

def load(n): return Image.open(SRC / f"{n}.jpg").convert("RGB")

def save(im, n, size=None, q=82):
    if size: im = im.copy(); im.thumbnail((size, size), Image.LANCZOS)
    im.save(OUT / f"{n}.webp", "WEBP", quality=q, method=6)

def key_background(im, seeds, light=175, sat=26, grow=1, solid=0):
    """Make the light, grey (low-saturation) area connected to the seed points transparent."""
    a = np.asarray(im).astype(np.int16)
    mx, mn = a.max(2), a.min(2)
    bg = (mn >= light) & ((mx - mn) <= sat)
    lab, _ = ndimage.label(bg)
    keep = set(lab[y, x] for x, y in seeds if lab[y, x])
    mask = np.isin(lab, list(keep))
    if grow: mask = ndimage.binary_dilation(mask, iterations=grow) & bg | mask
    if solid:  # the object is one solid shape: close gaps in its outline and fill it in
        obj = ndimage.binary_closing(~mask, iterations=solid)
        mask = ~ndimage.binary_fill_holes(obj)
    alpha = np.where(mask, 0, 255).astype(np.uint8)
    alpha = np.asarray(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(0.8)))
    return Image.fromarray(np.dstack([np.asarray(im), alpha]).astype(np.uint8), "RGBA")

def edges(w, h, step=8):
    return [(x, 0) for x in range(0, w, step)] + [(x, h - 1) for x in range(0, w, step)] + \
           [(0, y) for y in range(0, h, step)] + [(w - 1, y) for y in range(0, h, step)]

def trim(im, pad=8):
    bb = im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
    if not bb: return im
    x0, y0, x1, y1 = bb
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))

def square(im):
    s = max(im.size); c = Image.new("RGBA", (s, s), (0, 0, 0, 0)); c.paste(im, ((s - im.width) // 2, (s - im.height) // 2)); return c

# Badges: round medallions, cut to the circle.
for n in ("badge-hot", "badge-warm", "badge-cold"):
    im = load(n); w, h = im.size
    a = np.asarray(im).astype(np.int16); dark = (a.max(2) - a.min(2) > 30) | (a.min(2) < 150)
    ys, xs = np.nonzero(dark); cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    r = max(xs.max() - xs.min(), ys.max() - ys.min()) / 2 + 6
    m = Image.new("L", (w, h), 0); ImageDraw.Draw(m).ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
    rgba = im.convert("RGBA"); rgba.putalpha(m.filter(ImageFilter.GaussianBlur(1.2)))
    save(square(trim(rgba, 2)), n, 160)

# Gear plates: keep the cream paper, square crop.
for n in ("gear-binoculars", "gear-night-vision", "gear-thermal", "gear-trail-cam", "gear-plaster", "gear-newspaper"):
    save(load(n), n, 256)

# Tab icons: key out the baked-in checkerboard from the edges.
for n in ("tab-map", "tab-journal", "tab-camera", "tab-bag"):
    im = load(n); w, h = im.size
    save(square(trim(key_background(im, edges(w, h), solid=10))), n, 128, 88)

# Menu border: key out checker outside and inside the frame.
im = load("menu-border"); w, h = im.size
save(key_background(im, edges(w, h) + [(w // 2, h // 2), (w // 3, h // 3), (2 * w // 3, 2 * h // 3)]), "menu-border", 512, 88)

# Viewfinder: open the screen so the camera shows through.
im = load("viewfinder-frame"); w, h = im.size
inner = key_background(im, [(w // 2, int(h * 0.35)), (w // 2, int(h * 0.2)), (w // 2, int(h * 0.5))], light=150, sat=60, grow=2)
outer = key_background(im, edges(w, h, 4), light=200, sat=40)
a = np.minimum(np.asarray(inner.getchannel("A")), np.asarray(outer.getchannel("A")))
inner.putalpha(Image.fromarray(a)); vf = trim(inner, 0)
# Keep the frame and its screws, drop the painted control panel (the app draws real controls there).
cut, tail = 790, 30
frame = Image.new("RGBA", (vf.width, cut + tail), (0, 0, 0, 0))
frame.paste(vf.crop((0, 0, vf.width, cut)), (0, 0)); frame.paste(vf.crop((0, vf.height - tail, vf.width, vf.height)), (0, cut))
save(frame, "viewfinder-frame", 1280, 86)

# Paper: tile and card page.
save(load("paper-texture"), "paper-texture", 512, 76)
# The card page: paint out its compass (the app draws a live one in that corner).
page = load("hunt-card-page")
x0, y0, x1, y1, dy = 52, 28, 280, 262, 300
patch = page.crop((x0, y0 + dy, x1, y1 + dy))
m = Image.new("L", patch.size, 0); ImageDraw.Draw(m).rounded_rectangle((14, 14, patch.width - 14, patch.height - 14), 40, fill=255)
page.paste(patch, (x0, y0), m.filter(ImageFilter.GaussianBlur(10)))
save(page, "hunt-card-page", 900, 78)
print("ok", sorted(p.name for p in OUT.iterdir()))
