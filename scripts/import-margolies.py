#!/usr/bin/env python3
"""
Roadside attractions from John Margolies' Roadside America photographs (Library of Congress,
no known restrictions): statues, Muffler Men, dinosaurs, teepees, giant things, buildings shaped
like what they sell. Taken 1969-2008, so some are gone; the spot is the town's, not the exact one.

  python3 scripts/import-margolies.py Margolies-best.csv

Adds them to public/atlas/places/<ST>.json under "roadside" (skipping ones already there) and writes
public/atlas/margolies.json: id -> [year, photo number, LCCN, town]. Then run
node scripts/build-us-places.mjs.
"""
import csv, json, math, re, sys
from collections import defaultdict

SRC = sys.argv[1]
STATES = {f["properties"]["name"]: f["properties"]["abbr"] for f in json.load(open("public/atlas/states.geojson"))["features"]}
SUBJ = re.compile(r"^(Sculpture|Dinosaurs|Mimetic buildings|Tipis|Statues|Giants|Animal sculpture)", re.I)
TITLE = re.compile(r"world'?s (largest|biggest|tallest|only)|muffler man|paul bunyan|babe the blue ox|statue|giant|dinosaur|mystery spot|wigwam|teepee|tipi|\bbig [a-z]+|corn palace|cadillac ranch|carhenge|ball of twine|sculpture", re.I)
SKIP = re.compile(r"\b(motels?|hotels?|inn|lodge|cabins?|courts|gas station|service station|sinclair|texaco|mobil|amoco|shell|gulf|bank|theaters?|theatres?|courthouse|barber|bar|liquor|billboard|slide|raceway|golf|stores?|shops?|cafe|restaurant|supper club|diner|pancake|bottling|company)\b", re.I)
VIEW = re.compile(r"\b(view|detail|close-?up|angle|vertical|horizontal|night|alternate|another|left|right|front|rear|side|back|interior)\b", re.I)
# Mini-golf holes, bits of a bigger thing, and shops that only showed up for the word "big".
JUNK = re.compile(r"\bholes?\b|-entire|^entry$|^entrance|photo opportunity|^gifts? and|town square|\btail$|headless|^fountain|^staff statue|laundromat|mobile home|foam|heating|auto center|grocery|food center|city news|fish market|cities service|^big ben$|profile$|^teepee (shed|structure)s?$|^(barney rubble|fred flintstone|dutch prospector) statue$", re.I)
GENERIC = {"statue", "statues", "sign", "the", "a", "and", "of", "at", "big", "giant", "teepee", "tipi", "dinosaur", "dinosaurs", "sculpture"}

def words(s):
    return {w for w in re.findall(r"[a-z0-9]+", s.lower()) if w not in GENERIC and len(w) > 2}

def miles(a, b):
    return math.hypot((a[0] - b[0]) * 69, (a[1] - b[1]) * 69 * math.cos(math.radians(a[0])))

groups = {}
for x in csv.DictReader(open(SRC, encoding="utf-8", errors="replace")):
    if x["Country"].strip() != "United States": continue
    st = STATES.get(x["State"].strip())
    if not st or not x["x"].strip(): continue
    subs = [x[f"Subject_{i}"].strip() for i in range(1, 6)]
    title = x["Title"].replace("\ufffd", "")
    if not (any(SUBJ.match(s) for s in subs) or TITLE.search(title)): continue
    city = x["City"].strip()
    parts = [p.strip() for p in title.split(",")]
    idx = next((i for i, p in enumerate(parts) if p == city), len(parts))
    keep = [re.sub(r"\s*\((back|front|detail|[^)]*view)\)", "", p).strip() for p in parts[:idx]]
    keep = [p for p in keep if p and not VIEW.search(p) and not re.match(r"^(Route|Highway|U\.?S\.?|I-|State Route|\d)", p) and not re.search(r"\b(street|avenue|road|boulevard|highway|route|drive|lane|blvd)\b", p, re.I)]
    if not keep: continue
    name = re.sub(r"\s+", " ", keep[0]).strip()
    name = re.sub(r"\s*\([^)]*$", "", name).strip()
    if not name or JUNK.search(name): continue
    name = name[0].upper() + name[1:]
    if SKIP.search(name) and not re.search(r"statue|muffler man|world'?s", name, re.I): continue
    year = (re.findall(r"\d{4}", x["Date_Created"]) or [""])[0]
    key = (re.sub(r"[^a-z0-9]", "", name.lower()), city.lower(), st)
    g = groups.get(key)
    if g: g["years"].add(year); continue
    img = x["Full_Image"].strip()
    groups[key] = dict(name=name, city=city, st=st, lat=float(x["y"]), lon=float(x["x"]), years={year}, lccn=x["LCCN"].strip(), img=img, link=x["Item_link"].strip())

added, kept_side, skipped = defaultdict(list), {}, 0
bundles = {}
for g in sorted(groups.values(), key=lambda g: (g["st"], g["name"])):
    path = f"public/atlas/places/{g['st']}.json"
    if g["st"] not in bundles: bundles[g["st"]] = json.load(open(path))
    rows = bundles[g["st"]].setdefault("roadside", [])
    w = words(g["name"])
    dup = False
    for r in rows + added[g["st"]]:
        d = miles((g["lat"], g["lon"]), (r["lat"], r["lon"]))
        if d < 8 and (w & words(r["name"]) or (not w and d < 1)): dup = True; break
    if dup: skipped += 1; continue
    pid = f"p:roadside:{g['st']}:mrg{g['lccn']}"
    row = {"id": pid, "name": g["name"], "lat": round(g["lat"], 5), "lon": round(g["lon"], 5), "pts": 15}
    added[g["st"]].append(row)
    years = sorted(y for y in g["years"] if y)
    # The photo's number ("04100/04196"): tile.loc.gov/storage-services/service/pnp/mrg/<n>r.jpg.
    num = re.search(r"/mrg/(\d+/\d+)r\.jpg", g["img"])
    kept_side[pid] = [years[0] if years else "", num.group(1) if num else "", g["lccn"], g["city"]]

for st, rows in added.items():
    bundles[st]["roadside"].extend(rows)
    json.dump(bundles[st], open(f"public/atlas/places/{st}.json", "w"), separators=(",", ":"))
json.dump(kept_side, open("public/atlas/margolies.json", "w"), separators=(",", ":"))
print(f"{sum(len(v) for v in added.values())} added, {skipped} already there, {len(groups)} found")
