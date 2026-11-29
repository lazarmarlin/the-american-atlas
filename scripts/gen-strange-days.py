#!/usr/bin/env python3
"""Turn data/strange-days.csv into src/lib/strange-days.ts.

  python3 scripts/gen-strange-days.py data/strange-days.csv src/lib/strange-days.ts

Each row is a Strange Day: a rare, true-ish oddity that can happen anywhere ("Have to be there?" No)
and becomes a newspaper clipping in the field guide. "When" sets its anniversary: a full date makes
it likely on that day; a month or a season makes it a little likelier then. Extras per event
(the map effect, night only, a creature it links to) are below.
"""
import csv, json, re, sys

src, out = sys.argv[1], sys.argv[2]
MONTHS = {m: i + 1 for i, m in enumerate("january february march april may june july august september october november december".split())}
SEASONS = {"spring": [3, 4, 5], "summer": [6, 7, 8], "autumn": [9, 10, 11], "fall": [9, 10, 11], "winter": [12, 1, 2]}

# The map effect (a glyph drifting over the screen), and anything special.
EXTRA = {
    "meat-from-a-clear-sky": {"glyph": "🥩"},
    "fish-on-dry-ground": {"glyph": "🐟"},
    "a-giant-in-the-dirt": {"glyph": "🗿"},
    "a-second-giant": {"glyph": "🗿"},
    "something-just-landed": {"glyph": "🛸"},
    "the-turtle-nobody-caught": {"glyph": "🐢", "creature": "beast-of-busco"},
    "pits-in-the-glass": {"glyph": "🔍"},
    # The Leonids peak every year around November 17: any night that week.
    "the-night-the-stars-fell": {"glyph": "☄️", "night": True, "span": 8},
    "a-ship-before-airplanes": {"glyph": "🚬"},
    "life-on-the-moon": {"glyph": "🌕"},
    "the-mermaid-in-the-jar": {"glyph": "🧜"},
    "a-serpent-for-the-hotel": {"glyph": "🐍"},
}

def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower().replace("'", "")).strip("-")

events = []
for r in csv.DictReader(open(src, encoding="utf-8")):
    if not r["Event"].strip():
        continue
    eid = slug(r["Event"])
    when = r["When"].strip()
    e = {"id": eid, "title": r["Event"].strip(), "see": r["What you see"].strip(), "card": r["The card"].strip(), "place": r["Real place"].strip(), "when": when}
    m = re.match(r"([A-Za-z]+)\s+(\d{1,2}),", when)
    if m and m.group(1).lower() in MONTHS:
        e["month"], e["day"] = MONTHS[m.group(1).lower()], int(m.group(2))
    else:
        m = re.match(r"([A-Za-z]+)\s+\d{4}", when)
        if m and m.group(1).lower() in MONTHS:
            e["months"] = [MONTHS[m.group(1).lower()]]
        elif m and m.group(1).lower() in SEASONS:
            e["months"] = SEASONS[m.group(1).lower()]
    x = EXTRA.get(eid, {})
    e["glyph"] = x.get("glyph", "📰")
    for k in ("night", "span", "creature"):
        if k in x:
            e[k] = x[k]
    events.append(e)

lines = ["  " + json.dumps(e, ensure_ascii=False) + "," for e in events]
open(out, "w", encoding="utf-8").write(
    "// Generated from data/strange-days.csv by scripts/gen-strange-days.py. Edit the CSV, then regenerate:\n"
    "//   python3 scripts/gen-strange-days.py data/strange-days.csv src/lib/strange-days.ts\n\n"
    "export type StrangeDay = {\n"
    "  id: string;\n  title: string;\n  /** What happens on your screen. */\n  see: string;\n  /** The clipping. */\n  card: string;\n"
    "  place: string;\n  when: string;\n  /** Its anniversary (likely that day). */\n  month?: number;\n  day?: number;\n"
    "  /** Days the anniversary lasts, from that date (default 1). */\n  span?: number;\n"
    "  /** A little likelier in these months. */\n  months?: number[];\n  /** Only after dark. */\n  night?: boolean;\n"
    "  /** What drifts across the screen. */\n  glyph: string;\n  /** A field guide creature it's about. */\n  creature?: string;\n};\n\n"
    "export const STRANGE_DAYS: StrangeDay[] = [\n" + "\n".join(lines) + "\n];\n"
)
print(len(events), "strange days:", ", ".join(f"{e['id']}{' @'+str(e['month'])+'/'+str(e['day']) if 'day' in e else ''}" for e in events))
