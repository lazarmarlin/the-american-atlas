"""Get the Squatchmaster Pro Shop art ready for Hollow Creek.
Source: art/sightings/hollow-creek/{proshop-outside,proshop,portrait-brock}.jpg -> public/hollow-creek/*.webp
The outside is painted as a whole scene (neighbours, cobbles): cut the building out, with its planters,
steps and carpet, and let the cobbles under it fade into the town's paper."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops

SRC = Path("art/sightings/hollow-creek"); OUT = Path("public/hollow-creek")

# The building (in the 832 x 1248 painting): roof, both walls, planters, steps and the red carpet.
BUILDING = [(161, 362), (385, 274), (793, 402), (793, 910), (672, 1040), (640, 1066), (560, 1076), (470, 1082),
            (402, 1118), (298, 1076), (232, 1012), (160, 942), (98, 928), (92, 790), (161, 756)]
im = Image.open(SRC / "proshop-outside.jpg").convert("RGB")
w, h = im.size
hard = Image.new("L", (w, h), 0); ImageDraw.Draw(hard).polygon(BUILDING, fill=255)
hard = hard.filter(ImageFilter.GaussianBlur(2.5))
# The ground under it: a wide oval of cobbles that fades out, kept below the neighbours' walls.
ground = Image.new("L", (w, h), 0); ImageDraw.Draw(ground).ellipse((40, 860, 860, 1150), fill=200)
ground = ground.filter(ImageFilter.GaussianBlur(38))
cut = Image.new("L", (w, h), 0); ImageDraw.Draw(cut).rectangle((0, 830, w, h), fill=255)
ground = ImageChops.multiply(ground, cut.filter(ImageFilter.GaussianBlur(20)))
alpha = ImageChops.lighter(hard, ground)
rgba = im.convert("RGBA"); rgba.putalpha(alpha)
bb = alpha.point(lambda v: 255 if v > 10 else 0).getbbox()
rgba = rgba.crop(bb)
rgba.thumbnail((480, 480), Image.LANCZOS)
rgba.save(OUT / "proshop-outside.webp", "WEBP", quality=86)

# The room: 3:2 like the other shops.
room = Image.open(SRC / "proshop.jpg").convert("RGB").resize((1040, 693), Image.LANCZOS)
room.save(OUT / "proshop.webp", "WEBP", quality=82)

# Brock, like the other townsfolk.
Image.open(SRC / "portrait-brock.jpg").convert("RGB").resize((256, 256), Image.LANCZOS).save(OUT / "portrait-brock.webp", "WEBP", quality=84)
print("ok", rgba.size)
