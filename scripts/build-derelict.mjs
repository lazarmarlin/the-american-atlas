#!/usr/bin/env node
/**
 * Abandoned buildings, our own copy: every named closed school, church, hospital, theater, hotel,
 * factory, dead mall and ruin in OpenStreetMap, from the data/raw-derelict branch
 * (.github/workflows/fetch-derelict.yml), into the atlas as the "derelict" kind:
 *   public/atlas/places/<ST>.json   derelict: [{ id, name, lat, lon, pts }]
 *   public/atlas/explorer/<ST>.json facts { a, w, d, y0?, y1?, wp? }, merged with the rest
 *   public/atlas/explorer/access.json
 * then the usual follow-ups (catalog index, nationwide files, badges).
 *
 *   git fetch origin data/raw-derelict && git worktree add /tmp/raw-derelict origin/data/raw-derelict
 *   RAW=/tmp/raw-derelict node scripts/build-derelict.mjs [--no-follow]
 *
 * What it was and whether you can go follow src/lib/explorer-osm.ts (the same rules, for areas
 * looked up live).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ATLAS = path.join(ROOT, "public", "atlas");
const RAW = process.env.RAW ?? "/tmp/raw-derelict";
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const KIND = "derelict";
const POINTS = 10;

// ---------------------------------------------------------------- the raw rows
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".json")) files.push(p);
  }
};
walk(RAW);
const raw = files.flatMap((f) => readJson(f));
console.log(`${raw.length} named places in ${files.length} files`);

// ---------------------------------------------------------------- which ones, and what they were
const AMENITY = /^(school|place_of_worship|hospital|clinic|sanatorium|nursing_home|theatre|cinema|prison|college|university|library|townhall|courthouse|fire_station|police|post_office|community_centre|arts_centre|bank|bus_station)$/;
const TOURISM = /^(hotel|motel|theme_park|resort|attraction|zoo|museum)$/;
const MAN_MADE = /^(works|mill|kiln|water_tower|silo|lighthouse|chimney|gasometer|furnace|mineshaft)$/;
const LEISURE = /^(stadium|water_park|sports_centre|ice_rink|bowling_alley|amusement_arcade)$/;
const SHOP = /^(mall|department_store)$/;
const pre = (t, key, re) => [t[`disused:${key}`], t[`abandoned:${key}`]].some((v) => v != null && (re ? re.test(v) : true));

/** The same selection as the Overpass query in explorer-osm.ts. */
function wanted(t) {
  if (pre(t, "amenity", AMENITY) || pre(t, "building") || pre(t, "tourism", TOURISM) || pre(t, "man_made", MAN_MADE) || pre(t, "industrial") || pre(t, "leisure", LEISURE) || pre(t, "shop", SHOP)) return true;
  if (t.building === "ruins" || t.building === "abandoned" || t.historic === "ruins") return true;
  if (t.building && (t.abandoned === "yes" || t.disused === "yes")) return true;
  return false;
}

const WHAT = [
  [/^(school|college|university)$/, "Closed school"],
  [/^place_of_worship$/, "Closed church"],
  [/^(hospital|clinic|sanatorium|nursing_home)$/, "Closed hospital"],
  [/^(theatre|cinema)$/, "Closed theater"],
  [/^prison$/, "Closed prison"],
  [/^(hotel|motel|resort)$/, "Closed hotel"],
  [/^mall$/, "Dead mall"],
  [/^department_store$/, "Closed department store"],
  [/^(theme_park|water_park|amusement_arcade|attraction|zoo)$/, "Closed amusement park"],
  [/^(stadium|sports_centre|ice_rink|bowling_alley)$/, "Closed arena"],
  [/^(works|mill|kiln|furnace|chimney|gasometer|industrial|factory|manufacture|warehouse)$/, "Old factory or mill"],
  [/^(water_tower|silo|lighthouse|mineshaft)$/, "Old tower or works"],
  [/^(library|townhall|courthouse|fire_station|police|post_office|community_centre|arts_centre|bank|bus_station|museum)$/, "Closed public building"],
];
function whatItWas(t) {
  if (t.historic === "ruins" || t.building === "ruins") return "Ruins";
  for (const key of ["amenity", "tourism", "shop", "leisure", "man_made", "industrial", "building"]) {
    const v = t[`disused:${key}`] ?? t[`abandoned:${key}`] ?? (t.abandoned === "yes" || t.disused === "yes" ? t[key] : undefined);
    if (!v) continue;
    for (const [re, label] of WHAT) if (re.test(v)) return label;
    if (key === "industrial") return "Old factory or mill";
  }
  if (t["disused:building"] === "school" || t["abandoned:building"] === "school") return "Closed school";
  return "Abandoned building";
}
const WHY = {
  check: "From OpenStreetMap: closed and empty. Most abandoned buildings are private property: look for signs, and ask first.",
  private: "Marked private on OpenStreetMap. Don't go in without the owner's permission.",
  public: "Marked open to the public on OpenStreetMap.",
};
const goodName = (name) => name.trim().length >= 3 && !/^\d/.test(name) && !/^(ruins?|abandoned( building)?|old (building|house)|house|barn|shed|building|garage|church|school)$/i.test(name.trim());
const yearOf = (s) => {
  const m = /\b(1[6-9]\d\d|20[0-2]\d)\b/.exec(String(s ?? ""));
  return m ? Number(m[1]) : undefined;
};

// ---------------------------------------------------------------- geometry
const statesGeo = readJson(path.join(ATLAS, "states.geojson"));
const STATES = statesGeo.features.map((f) => {
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  let w = 180, e = -180, s = 90, n = -90;
  for (const poly of polys) for (const [x, y] of poly[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return { abbr: f.properties.abbr, polys, box: [w, s, e, n] };
});
function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPolys = (lon, lat, polys) => polys.some((poly) => inRing(lon, lat, poly[0]) && !poly.slice(1).some((h) => inRing(lon, lat, h)));
function stateOf(lon, lat) {
  for (const st of STATES) {
    const x = st.abbr === "AK" && lon > 0 ? lon - 360 : lon;
    const [w, s, e, n] = st.box;
    if (x < w - 0.01 || x > e + 0.01 || lat < s - 0.01 || lat > n + 0.01) continue;
    if (inPolys(x, lat, st.polys)) return st.abbr;
  }
  return null;
}
const areasOf = (file) =>
  readJson(path.join(ATLAS, "overlays", file)).features.map((f) => {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    let w = 180, e = -180, s = 90, n = -90;
    for (const poly of polys) for (const [x, y] of poly[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    return { name: f.properties.name, polys, box: [w, s, e, n] };
  });
const PARKS = areasOf("parks.geojson");
const RESERVATIONS = areasOf("reservations.geojson");
const insideOf = (areas, lat, lon) => areas.find((a) => lon >= a.box[0] && lon <= a.box[2] && lat >= a.box[1] && lat <= a.box[3] && inPolys(lon, lat, a.polys))?.name ?? null;
const milesApart = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
};
const normName = (s) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();

// ---------------------------------------------------------------- the atlas as it is
const places = {};
for (const st of STATES) places[st.abbr] = readJson(path.join(ATLAS, "places", `${st.abbr}.json`));
// The other explorer places, to skip one already in as a ruin or a lost landmark.
const others = [];
for (const bundle of Object.values(places)) for (const k of ["ghost", "ruins", "lost"]) for (const p of bundle[k] ?? []) if (p.lat != null) others.push({ ...p, ghost: k === "ghost" });
const grid = new Map();
const cell = (lat, lon) => `${Math.floor(lat * 20)}|${Math.floor(lon * 20)}`;
const near = (lat, lon) => {
  const out = [];
  const [a, b] = [Math.floor(lat * 20), Math.floor(lon * 20)];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(grid.get(`${a + i}|${b + j}`) ?? []));
  return out;
};
for (const p of others) {
  const k = cell(p.lat, p.lon);
  grid.set(k, [...(grid.get(k) ?? []), { ...p, other: true }]);
}

// ---------------------------------------------------------------- pick
const out = {}; // st → rows
const facts = {}; // st → id → facts
const access = {};
const tally = { kept: 0, notWanted: 0, badName: 0, noState: 0, dup: 0 };
const whatTally = {};
for (const [osm, name0, lat, lon, t] of raw) {
  const name = String(name0).trim().replace(/\s+/g, " ");
  if (!wanted(t)) { tally.notWanted++; continue; }
  if (!goodName(name)) { tally.badName++; continue; }
  const st = stateOf(lon, lat);
  if (!st) { tally.noState++; continue; }
  const key = normName(name);
  // The same place twice (a campus in parts, or a ruin already in the atlas): within a quarter mile
  // with the same name, or a few hundred feet of an explorer place already in.
  // A ghost town's own buildings (its church, its mill) are part of the town: the town's the place.
  if (near(lat, lon).some((o) => { const d = milesApart({ lat, lon }, o); return (d <= 0.25 && normName(o.name) === key) || (o.other && d <= (o.ghost ? 0.5 : 0.06)); })) { tally.dup++; continue; }
  const id = `p:${KIND}:${st}:osm${osm}`;
  const row = { id, name: name.slice(0, 90), lat, lon, pts: POINTS };
  (out[st] ??= []).push(row);
  const k = cell(lat, lon);
  grid.set(k, [...(grid.get(k) ?? []), row]);
  const what = whatItWas(t);
  whatTally[what] = (whatTally[what] ?? 0) + 1;
  let a = /^(private|no)$/.test(t.access ?? "") || t.ownership === "private" ? "private" : t.historic === "ruins" && /^(yes|permissive|public)$/.test(t.access ?? "") ? "public" : "check";
  let w = WHY[a];
  const res = insideOf(RESERVATIONS, lat, lon);
  const park = a === "check" ? insideOf(PARKS, lat, lon) : null;
  if (res) { a = "private"; w = `On tribal land (${res}): ask the tribe before you visit.`; }
  else if (park && what === "Ruins") { a = "public"; w = `In ${park}: open to visit (check its hours).`; }
  access[id] = a;
  const f = { a, w, d: what };
  const y0 = yearOf(t.start_date);
  const y1 = yearOf(t.end_date);
  if (y0) f.y0 = y0;
  if (y1 && (!y0 || y1 >= y0)) f.y1 = y1;
  if (/^en:/.test(t.wikipedia ?? "")) f.wp = t.wikipedia.slice(3);
  (facts[st] ??= {})[id] = f;
  tally.kept++;
}
console.log("Picked:", JSON.stringify(tally));
console.log("What:", JSON.stringify(whatTally));

// ---------------------------------------------------------------- write
for (const [st, bundle] of Object.entries(places)) {
  const rows = (out[st] ?? []).sort((a, b) => a.name.localeCompare(b.name));
  if (rows.length) bundle[KIND] = rows;
  else delete bundle[KIND];
  fs.writeFileSync(path.join(ATLAS, "places", `${st}.json`), JSON.stringify(bundle));
}
const EX = path.join(ATLAS, "explorer");
const accessAll = readJson(path.join(EX, "access.json"));
for (const id of Object.keys(accessAll)) if (id.startsWith(`p:${KIND}:`)) delete accessAll[id];
Object.assign(accessAll, access);
fs.writeFileSync(path.join(EX, "access.json"), JSON.stringify(accessAll));
for (const st of STATES.map((s) => s.abbr)) {
  const file = path.join(EX, `${st}.json`);
  const cur = fs.existsSync(file) ? readJson(file) : {};
  for (const id of Object.keys(cur)) if (id.startsWith(`p:${KIND}:`)) delete cur[id];
  Object.assign(cur, facts[st] ?? {});
  if (Object.keys(cur).length) fs.writeFileSync(file, JSON.stringify(cur));
}
const meta = readJson(path.join(ATLAS, "meta.json"));
if (!meta.categories.some((c) => c.id === KIND)) meta.categories.push({ id: KIND, label: "Abandoned buildings", count: 0 });
fs.writeFileSync(path.join(ATLAS, "meta.json"), JSON.stringify(meta));
const perState = Object.fromEntries(Object.entries(out).map(([st, rows]) => [st, rows.length]).sort((a, b) => b[1] - a[1]));
console.log("By state:", JSON.stringify(perState));

if (!process.argv.includes("--no-follow")) {
  for (const script of ["fix-atlas-data.mjs", "build-catalog-index.mjs", "build-us-places.mjs", "build-category-badges.mjs"]) {
    console.log(`→ ${script}`);
    execFileSync(process.execPath, [path.join(ROOT, "scripts", script)], { stdio: "inherit", cwd: ROOT });
  }
}
