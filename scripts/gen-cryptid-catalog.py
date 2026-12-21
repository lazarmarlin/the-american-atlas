#!/usr/bin/env python3
"""Turn the team's approved catalog (CSV) into src/lib/cryptid-catalog.ts."""
import csv, json, re, sys, hashlib

src, out = sys.argv[1], sys.argv[2]
rows = [r for r in csv.DictReader(open(src, encoding="utf-8")) if (r.get("Team call") or "").strip().lower() != "cut"]

ALL = "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR".split()
REGIONS = {
    "Northwest": ["WA", "OR", "ID"],
    "North woods": ["MN", "WI", "MI", "ME", "NH", "VT", "NY"],
    "Southeast": ["AL", "GA", "FL", "SC", "NC", "TN", "MS", "LA", "AR", "KY", "VA"],
    "Midwest": ["OH", "IN", "IL", "MI", "WI", "MN", "IA", "MO", "KS", "NE", "SD", "ND"],
    "Great Plains": ["ND", "SD", "NE", "KS", "OK", "MT", "WY", "CO"],
    "Plains": ["ND", "SD", "NE", "KS", "OK", "TX"],
    "Appalachia": ["WV", "KY", "TN", "NC", "VA", "PA", "OH", "MD"],
    "East": ["ME", "NH", "VT", "MA", "RI", "CT", "NY", "NJ", "PA", "DE", "MD", "VA", "NC", "SC", "GA", "FL", "WV"],
    "Northeast": ["ME", "NH", "VT", "MA", "RI", "CT", "NY", "NJ", "PA"],
    "North": ["WA", "ID", "MT", "ND", "MN", "WI", "MI", "NY", "VT", "NH", "ME", "SD", "IA", "IL", "IN", "OH", "PA", "MA", "CT", "RI", "NJ", "AK", "CO", "UT", "WY", "NE", "OR"],
    "West": ["WA", "OR", "CA", "NV", "ID", "MT", "WY", "UT", "CO", "AZ", "NM"],
    "Coasts": ["ME", "NH", "MA", "RI", "CT", "NY", "NJ", "DE", "MD", "VA", "NC", "SC", "GA", "FL", "AL", "MS", "LA", "TX", "CA", "OR", "WA", "AK", "HI", "PR"],
    "Great Lakes": ["MN", "WI", "MI", "IL", "IN", "OH", "PA", "NY"],
    "lakes": [],
    "Apple country": ["WA", "NY", "MI", "PA", "VA", "NC", "OR", "CA", "VT", "NH", "ME", "MA", "OH", "WI"],
    "Cave country": ["KY", "TN", "MO", "AR", "VA", "WV", "AL", "IN", "TX", "NM", "SD", "PA"],
    "IL to CA": ["IL", "MO", "KS", "OK", "TX", "NM", "AZ", "CA"],
    "All (East)": ["ME", "NH", "VT", "MA", "RI", "CT", "NY", "NJ", "PA", "DE", "MD", "VA", "WV", "NC", "SC", "GA", "FL", "AL", "MS", "TN", "KY", "OH", "IN", "MI", "IL", "WI"],
}

def states_of(text):
    text = (text or "").strip()
    if not text or text == "All":
        return None
    if text in REGIONS:
        return REGIONS[text] or None
    out = []
    for part in [p.strip() for p in text.split(",")]:
        if part in REGIONS:
            out += REGIONS[part]
        elif part in ALL:
            out.append(part)
        elif part in ("Coasts", "lakes"):
            pass
        else:
            raise SystemExit(f"Unknown state/region: {part!r} in {text!r}")
    seen = []
    for s in out:
        if s not in seen:
            seen.append(s)
    return seen or None

# Hunt spot kinds: woods, high, water, park, graves, ruins, bridge, library
HAB = [
    (r"librar", "library"),
    (r"cemeter|crossroad", "graves"),
    (r"bridge|trestle|culvert", "bridge"),
    (r"ruin|mine|ghost town|industrial|factor|abandoned|cave|rail yard|old houses|ancient walls|earthwork", "ruins"),
    (r"lake|river|creek|bay|harbor|pier|reservoir|dam|coast|sea|beach|pond|waterfall|wetland|marsh|swamp|bayou|bog|stream|spillway|tidal|delta|lighthouse", "water"),
    (r"forest|woods|wood|taiga|thicket|hollow|holler|grove|trail", "woods"),
    (r"mountain|overlook|ridge|bluff|hill|canyon|mesa|volcano|badland|desert|glacier|slope|peak|rim|plateau|valley|arroyo", "high"),
    (r"park|prairie|field|farm|pasture|ranch|town|yard|suburb|street|road|roadside|parking|rest area|diner|gas station|mall|city|stadium|lot|plains|open sky|anywhere|lumber|billboard|tower|brush|island|highway|interchange|orchard|corn", "park"),
]
def habitats_of(r):
    text = f"{r['Habitat']} {r['Home / spot']}".lower()
    found = []
    for pat, kind in HAB:
        if re.search(pat, text) and kind not in found:
            found.append(kind)
    return found or ["park"]

# Time of day: day / dusk (dawn too) / evening (night) / any. Weather and season kept for later.
def when_of(text):
    t = (text or "").lower()
    has = lambda w: re.search(rf"\b{w}\b", t)
    if has("any"):
        return "any"
    if has("night") or has("full moon"):
        return "evening" if not has("day") else "any"
    if has("dusk") or has("dawn"):
        return "dusk"
    if has("day"):
        return "day"
    return "any"

WEATHER = ["fog", "rain", "storm", "snow", "wind", "after rain", "clear", "calm water", "low tide", "full moon"]
def weather_of(text):
    t = (text or "").lower()
    w = [x for x in WEATHER if x in t and not (x == "rain" and "after rain" in t)]
    return w or None

SEASONS = {"spring": [3, 4, 5], "summer": [6, 7, 8], "autumn": [9, 10, 11], "winter": [12, 1, 2], "march": [3]}
def months_of(text):
    t = (text or "").lower()
    for k, v in SEASONS.items():
        if k in t:
            return v
    return None

def body_of(name, legend, habitat):
    t = f"{name} {legend} {habitat}".lower()
    rules = [
        (r"light|wisp|glow|glim|orb|lantern|lights|blinker|neon|ghost|lady in white|weeping|watchers|shadow|spirit|marchers|tommyknock|wanderer|trucker|echo|ember", "glow"),
        (r"serpent|snake|sturgeon|fish|trout|octopus|wyrm|grub|eel|tessie|lake monster|sea|river monster|whitey|champ|bessie|chessie|cassie|memphre|sharlie|connie|claude|illie|ray\b|normie|pepie|altamaha|cadborosaurus|miniwashitu|tizheruk|elsie", "serpent"),
        (r"bird|winged|wing|moth|bat|thunderbird|piasa|owl|hawk|heron|crane|gull|devil|snallygaster|phantom|demon|nain|van meter", "winged"),
        (r"dog|hound|wolf|canine|coyote|rougarou|black dog|snarly|shunka|dwayyo|wampus|cat|panther|howler|beast of", "hound"),
        (r"jackalope|rabbit|bunny|kangaroo|frog|toad|possum|cricket|puffball|hopper|squonk", "hopper"),
        (r"bigfoot|sasquatch|squatch|ape|wild ?man|hairy|grassman|booger|boojum|taku|man\b|goatman|monster|lizard man|nightcrawler|goblin|figure|woman|girl|giant|knight|walker|strider|troll|ghoul", "biped"),
        (r"gremlin|shusher|tick|menehune|pukwudgie|melon|albatwitch|wood devil|little|small|crab|snapper|raccoon|goblin|agropelter|tumbler", "small"),
    ]
    for pat, body in rules:
        if re.search(pat, t):
            return body
    return "beast"

PALETTE = {
    "biped": ["#6d5238", "#5a4636", "#4e3b2c", "#6a6a5a", "#5f6b3a", "#7a6248", "#4f4a42"],
    "beast": ["#3c4a2e", "#6b4e3a", "#5a5a3a", "#7a5a3a", "#4a3f35", "#6a5040"],
    "serpent": ["#3f6b6a", "#2f5a6b", "#4a6a5a", "#356070", "#5a7a6a", "#2e4f5e"],
    "winged": ["#5a4a4a", "#4b5a6b", "#6b3b2e", "#5a4a6b", "#3e3e4e", "#7a4a3a"],
    "small": ["#8a6d3b", "#7a5a8a", "#5a7a8a", "#8a7a5a", "#6a8a5a", "#9a6a4a"],
    "glow": ["#6fd18a", "#c9a26b", "#8ac9e8", "#e8c86f", "#b39ae8", "#e88a8a"],
    "hound": ["#3a3330", "#9a9a9a", "#4a4a4a", "#5a4a3a", "#2e2a28", "#6a5a50"],
    "hopper": ["#b08a5a", "#7a9a5a", "#9a8a6a", "#6a8a7a", "#a07a5a"],
}

def slug(name):
    s = name.lower()
    s = re.sub(r"\(.*?\)", "", s)
    s = s.replace("'", "").replace("’", "").replace("–", "-")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s

# Existing ids, so caught specimens keep their creature.
KEEP_IDS = {
    "Jackalope": "jackalope", "Mothman": "mothman", "Jersey Devil": "jersey-devil", "Bigfoot": "bigfoot",
    "Skunk Ape": "skunk-ape", "Fouke Monster": "fouke", "Champ": "champ", "Hodag": "hodag",
    "Lizard Man of Scape Ore Swamp": "lizard-man", "Dogman": "dogman", "Snallygaster": "snallygaster",
    "Mogollon Monster": "mogollon", "Honey Island Swamp Monster": "honey-island", "Trailhead Tick-Mite": "tick-mite",
    "Swamp Glim": "swamp-glim", "Grave Hound": "grave-hound", "Culvert Grub": "culvert-grub",
    "Library Shusher": "shusher", "Canyon Echo": "canyon-echo",
}

# Legendaries: one real, public spot each (the hunt spot nearest it, within 1.5 miles, is where it shows up).
POINTS = {
    "Bigfoot (Bluff Creek)": [41.2394, -123.6522],      # Bluff Creek at Hwy 96, Six Rivers NF
    "Fresno Nightcrawler": [36.7378, -119.7871],         # Fresno
    "Kelly–Hopkinsville Goblins": [36.9529, -87.4817],   # Kelly, KY (roadside)
    "Pope Lick Monster": [38.2226, -85.5033],            # Pope Lick Park, below the trestle
    "Beast of Bladenboro": [34.5385, -78.7878],          # Bladenboro, NC
    "Jersey Devil": [39.6427, -74.6466],                 # Pine Barrens (as before)
    "Loveland Frog": [39.2689, -84.2638],                # Loveland, Little Miami River
    "Lake Worth Monster": [32.8270, -97.4590],           # Fort Worth Nature Center, Lake Worth
    "Hodag": [45.6366, -89.4121],                        # Rhinelander, WI
    "Flatwoods Monster": [38.7226, -80.6501],            # Flatwoods, WV
    "Mothman": [38.8445, -82.1371],                      # Point Pleasant (as before)
    "Jackalope": [42.7597, -105.3822],                   # Douglas, WY (as before)
    "Black Dog of the Hanging Hills": [41.5793, -72.8329],  # Castle Craig, Hubbard Park, Meriden, CT
    "Mount Davis Squatch": [39.786, -79.176],             # Mount Davis summit, Forbes State Forest, PA
}

# Traditional figures of living cultures: told with credit to their people, shown as an encounter
# (no silly traits, nicknames, bait or trading). Legend text rewritten where the draft was a note.
SACRED_ORIGINS = {"indigenous", "indigenous / religious"}
LEGEND_FIX = {
    "Skinwalker": "In Diné (Navajo) tradition, a person who has taken a dark path and can wear an animal's form. Many Diné prefer not to speak of them; this entry only notes the story.",
    "Nightmarchers": "In Hawaiian tradition, the huakaʻi pō: a night procession of ancestral warriors along old trails. Those who meet them show respect and stay out of the way.",
    "Kushtaka": "In Tlingit stories, the land otter people of the Southeast Alaska coast, who can take human shape.",
    "Tizheruk": "A huge sea creature in the stories of the people of King Island, Alaska.",
    "Tahquitz": "In Cahuilla tradition, a powerful spirit who lives in Tahquitz Peak in the San Jacinto Mountains.",
    "Thunderbird": "In the traditions of many Native nations of the Plains and the Northwest, a great bird whose wings make thunder.",
    "Menehune": "In Hawaiian tradition, small master builders of Kauaʻi, said to finish a fishpond or wall in a single night.",
    "Mo'o": "In Hawaiian tradition, great lizard guardians of ponds and waterfalls.",
    "Piasa Bird": "A dragon-like bird painted on the Mississippi bluffs at Alton, first described by Marquette in 1673; tied to Illini stories.",
    "Pukwudgie of Indiana": "Small trickster folk of Algonquian stories, said to live around the earthworks at Mounds State Park.",
    "Pukwudgie": "Small trickster folk of Wampanoag stories, said to live in Freetown–Fall River State Forest.",
    "Wendigo": "In Algonquian traditions, a spirit of winter hunger and greed. The stories are warnings about what people can become.",
    "Miniwashitu": "In Lakota stories, a one-eyed, horned water creature of the Missouri River.",
    "Stick People (Stick Indians)": "In the stories of Plateau peoples, forest beings who whistle and lead travelers astray.",
    "Sasquatch (Sts'ailes giant)": "Sasq'ets, the forest giant of Sts'ailes (Halq'eméylem) stories. The English word 'Sasquatch' comes from this name.",
    "Snipe": "The beast of every snipe hunt. No one has ever caught one, so you'll be the first.",
}
NAME_FIX = {"Stick People (Stick Indians)": "Stick People", "Sasquatch (Sts'ailes giant)": "Sasq'ets"}
TRADITION = {
    "Skinwalker": "Diné (Navajo)", "Nightmarchers": "Hawaiian", "Kushtaka": "Tlingit", "Tizheruk": "King Island (Inupiaq)",
    "Tahquitz": "Cahuilla", "Thunderbird": "Plains and Northwest nations", "Menehune": "Hawaiian", "Mo'o": "Hawaiian",
    "Piasa Bird": "Illini", "Pukwudgie of Indiana": "Algonquian", "Pukwudgie": "Wampanoag", "Wendigo": "Algonquian",
    "Miniwashitu": "Lakota", "Stick People (Stick Indians)": "Plateau peoples", "Sasquatch (Sts'ailes giant)": "Sts'ailes",
}

BODY_FIX = {
    "White Thang": "biped", "Ozark Howler": "hound", "Wampus Cat": "hound", "Menehune": "small", "Mo'o": "serpent",
    "Kushtaka": "beast", "Snipe": "small", "Wolf Girl of Devil's River": "biped", "Pigman of Vermont": "biped",
    "Boojum": "biped", "Albatwitch": "small", "Dwayyo": "hound", "Michigan Nain Rouge": "small", "Dover Demon": "small",
    "Van Meter Visitor": "winged", "Flatwoods Monster": "biped", "Wood Devils": "biped", "Beast of Bray Road": "hound",
    "Grafton Monster": "biped", "Hellbender (real animal)": "serpent", "Phantom Kangaroo": "hopper",
    "Paul Bunyan's Babe (blue ox)": "beast", "Glawackus": "beast", "Lake Manitou Monster": "serpent",
    "Pascagoula River visitors": "glow", "Redwood Giant Snail": "beast", "Cranberry Bog Goblin": "small",
    "Chesapeake Crab Knight": "small", "Lake Okeechobee Gator-Moth": "winged", "Volcano Ember Goat": "beast",
    "Route 66 Road Coyote": "hound", "Desert Glass Lizard": "beast", "Grave Hound": "hound", "Skinwalker": "glow",
    "Beast of Busco (Oscar)": "beast", "Momo (Missouri Monster)": "biped", "Bunny Man": "biped",
    "Kelly–Hopkinsville Goblins": "small", "Squonk": "beast",
    "Pager Imp": "small", "Defib Eel": "serpent", "Autoclave Salamander": "beast", "Biohazard Blob": "small",
    "Linen Ghoul": "glow", "Gurney Crawler": "beast", "The Night Shift": "biped", "MRI Moth": "winged",
    "Sanatorium Hill Hound": "hound",
    # Added Nov 30 2026 (campus and big-box, goofy everyday ones, small-town folklore, road cousins).
    "The Pledge": "biped", "The Associate": "biped", "The RA": "glow", "The Night Manager": "biped", "The Registrar": "biped",
    "The Tailgater": "biped", "Shopping Cart Stray": "beast", "Lawn Flamingo Lurker": "winged", "Sock Goblin": "small",
    "Traffic Cone Gnome": "small", "Porch Light Mothling": "winged", "Lost Balloon Drifter": "glow", "Garden Gnome Night Shift": "small",
    "Curb Couch Crawler": "small", "Ice Cream Truck Phantom": "glow", "Squirrel Mob Boss": "small", "Pigeon Prophet": "winged",
    "Dewey Lake Monster": "biped", "Wolf Woman of Mobile": "biped", "Crawfordsville Monster": "winged", "Gray Man of Pawleys Island": "glow", "Lawton Wolfman": "biped",
    "Elbedritsch": "small", "Teakettler": "small", "Cactus Cat": "hound", "Belled Buzzard": "winged", "Whirling Whimpus": "beast",
    "I-90 Road Coyote": "hound", "I-80 Road Coyote": "hound", "I-95 Road Coyote": "hound", "I-10 Road Coyote": "hound",
}
HAB_FIX = {"Fouke Monster": ["water", "woods"], "Tizheruk": ["water"], "Honey Island Swamp Monster": ["water", "woods"],
           "Char-Man": ["bridge", "woods"], "I-90 Road Coyote": ["park"], "The Pledge": ["library", "park"], "The Professor": ["library", "park"],
           "The RA": ["library", "park"], "The Registrar": ["library", "park"], "Gray Man of Pawleys Island": ["water"]}

TIERS = {"legendary": "legendary", "regional": "regional", "common": "common"}
creatures, ids = [], set()
for r in rows:
    name = r["Creature"].strip()
    tier = TIERS[r["Tier"].strip().lower()]
    origin = r["Origin"].strip()
    sacred = origin.lower() in SACRED_ORIGINS
    cid = KEEP_IDS.get(name) or slug(name)
    # A new creature never takes an id kept for another (Bigfoot (Bluff Creek) is not Bigfoot), nor one
    # already used: it gets its parenthesis ("bluff-creek"), or else its states, added.
    if cid in ids or (name not in KEEP_IDS and cid in KEEP_IDS.values()):
        extra = re.search(r"\(([^)]+)\)", name)
        cid = f"{cid}-{slug(extra.group(1) if extra else (r['States'] or 'x'))}"
    assert cid not in ids, cid
    ids.add(cid)
    legend = LEGEND_FIX.get(name, r["Legend"].strip())
    if re.search(r"team call|probably cut|joke entry", legend, re.I):
        raise SystemExit(f"Legend still has a note: {name}: {legend}")
    c = {
        "id": cid,
        "name": NAME_FIX.get(name, name),
        "tier": tier,
        "habitats": HAB_FIX.get(name) or habitats_of(r),
        "when": when_of(r["Appears"]),
        "body": BODY_FIX.get(name) or body_of(name, r["Legend"], r["Habitat"]),
        "legend": legend,
        "origin": origin,
        "home": r["Home / spot"].strip(),
    }
    st = states_of(r["States"])
    if st and tier != "legendary":
        c["states"] = st
    elif tier != "legendary" and tier == "regional" and not st:
        pass  # nationwide regional (Snipe, Highway Ghost Trucker)
    if tier == "legendary":
        c["state"] = (r["States"] or "").strip() or None
        if name in POINTS:
            c["point"] = POINTS[name]
    w = weather_of(r["Appears"])
    if w:
        c["weather"] = w
    m = months_of(r["Appears"])
    if m:
        c["months"] = m
    if r["Gear needed"].strip():
        c["gear"] = r["Gear needed"].strip()
    if r["Bait"].strip() and not sacred:
        c["bait"] = r["Bait"].strip()
    if r["First reported"].strip():
        c["first"] = r["First reported"].strip()
    if (r["Hard night variant"] or "").strip().lower() == "yes":
        c["nightVariant"] = True
    if sacred:
        c["sacred"] = True
        c["tradition"] = TRADITION.get(name, "Native")
    if r["List"].strip() == "Originals":
        c["original"] = True
    # New, not released yet: only the test app has it (Team call "New"; clear it to release).
    if (r.get("Team call") or "").strip().lower() == "new":
        c["preview"] = True
    pal = PALETTE[c["body"]]
    c["color"] = pal[int(hashlib.md5(cid.encode()).hexdigest(), 16) % len(pal)]
    creatures.append(c)

# Bench Gremlin: in the game before the catalog; kept so specimens already caught still have a page.
creatures.append({"id": "bench-gremlin", "name": "Bench Gremlin", "tier": "common", "habitats": ["park"], "when": "day", "body": "small", "color": "#5a7a8a", "legend": "Lives under park benches and steals the last crumb.", "origin": "Original", "home": "Park benches", "original": True})

ORDER = ["id", "name", "tier", "habitats", "states", "state", "point", "when", "weather", "months", "body", "color", "legend", "origin", "tradition", "sacred", "original", "home", "gear", "bait", "first", "nightVariant", "preview"]
lines = []
for c in creatures:
    parts = [f"{k}: {json.dumps(c[k], ensure_ascii=False)}" for k in ORDER if k in c and c[k] is not None]
    lines.append("  { " + ", ".join(parts) + " },")

ts = f"""// Generated from data/cryptid-catalog.csv (the team-approved list) by scripts/gen-cryptid-catalog.py.
// To change it: edit the CSV, then run: python3 scripts/gen-cryptid-catalog.py data/cryptid-catalog.csv src/lib/cryptid-catalog.ts
// {len(creatures)} creatures ({sum(c['tier']=='legendary' for c in creatures)} legendary, {sum(c['tier']=='regional' for c in creatures)} regional, {sum(c['tier']=='common' for c in creatures)} common).
import type {{ Creature }} from "@/lib/cryptids";

export const CATALOG: Creature[] = [
{chr(10).join(lines)}
];
"""
open(out, "w", encoding="utf-8").write(ts)
print(len(creatures), "creatures;", "legendary", sum(c['tier']=='legendary' for c in creatures), "regional", sum(c['tier']=='regional' for c in creatures), "common", sum(c['tier']=='common' for c in creatures))
print("sacred:", [c["name"] for c in creatures if c.get("sacred")])
print("no point legendaries:", [c["name"] for c in creatures if c["tier"] == "legendary" and "point" not in c])
from collections import Counter
print("bodies:", Counter(c["body"] for c in creatures))
print("habitats:", Counter(h for c in creatures for h in c["habitats"]))
