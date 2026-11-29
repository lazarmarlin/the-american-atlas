#!/usr/bin/env python3
"""
Make the small US map Cryptid Hunt draws migration routes on: src/lib/hunt-usmap.json, built into
the app (loaded with the creature page, no download).

  python3 scripts/gen-us-map.py

From public/atlas/states.geojson: each state as a simplified SVG path (Albers projection, Alaska
and Hawai'i moved in below, Puerto Rico as a small square), plus each state's center for arrows.
"""
import json
import math
from pathlib import Path

from shapely.geometry import MultiPolygon, shape
from shapely.ops import transform

root = Path(__file__).resolve().parent.parent
geo = json.load(open(root / "public" / "atlas" / "states.geojson"))


def albers(lon0, lat0, lat1, lat2):
    r = math.radians
    n = (math.sin(r(lat1)) + math.sin(r(lat2))) / 2
    c = math.cos(r(lat1)) ** 2 + 2 * n * math.sin(r(lat1))
    rho0 = math.sqrt(c - 2 * n * math.sin(r(lat0))) / n

    def proj(lon, lat):
        rho = math.sqrt(c - 2 * n * math.sin(r(lat))) / n
        th = n * r(lon - lon0)
        return rho * math.sin(th), rho0 - rho * math.cos(th)

    return proj


conus = albers(-96, 37.5, 29.5, 45.5)
alaska = albers(-154, 50, 55, 65)
hawaii = albers(-157, 20.5, 19, 22)
W, H = 960, 600
S = 1070  # px per unit, lower 48


def place(proj, scale, dx, dy):
    def f(x, y, z=None):
        px, py = proj(x, y)
        return px * scale + dx, -py * scale + dy

    return f


fit = {
    "CONUS": place(conus, S, W / 2, H / 2 - 10),
    "AK": place(alaska, S * 0.35, 150, 500),
    "HI": place(hawaii, S, 300, 530),
}
paths, centers = {}, {}
for f in geo["features"]:
    abbr = f["properties"]["abbr"]
    g = shape(f["geometry"])
    if abbr == "AK":
        # Drop the far Aleutians that wrap past 180°.
        polys = [p for p in (g.geoms if isinstance(g, MultiPolygon) else [g]) if p.centroid.x < 0 and p.centroid.x > -175]
        g = MultiPolygon(polys)
    t = transform(fit.get(abbr, fit["CONUS"]), g)
    t = t.simplify(0.9 if abbr not in ("DC", "RI", "DE") else 0.3, preserve_topology=True)
    polys = t.geoms if isinstance(t, MultiPolygon) else [t]
    d = ""
    for p in polys:
        if p.area < 4 and abbr not in ("DC", "RI", "DE", "HI"):
            continue
        pts = list(p.exterior.coords)[:-1]
        d += "M" + "L".join(f"{x:.0f},{y:.0f}" for x, y in pts) + "Z"
    paths[abbr] = d
    c = t.representative_point() if abbr in ("FL", "MI", "LA", "MD", "VA", "MA", "NY") else t.centroid
    centers[abbr] = [round(c.x), round(c.y)]
# Puerto Rico: a small square off Florida.
paths["PR"] = "M800,540L830,540L830,556L800,556Z"
centers["PR"] = [815, 548]
out = {"w": W, "h": H, "paths": paths, "centers": centers}
dest = root / "src" / "lib" / "hunt-usmap.json"
dest.write_text(json.dumps(out, separators=(",", ":")))
print(f"{len(paths)} states, {dest.stat().st_size // 1024} KB")
