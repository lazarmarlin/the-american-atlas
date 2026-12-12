#!/usr/bin/env node
/**
 * Explorer mode's data, from Wikidata:
 *
 *  - New kinds of place in the atlas: ruins (and abandoned villages), lost landmarks (demolished
 *    buildings, stadiums and bridges with articles in several languages: you can stand where they
 *    stood), and rail trails and old rail lines. More ghost towns: former settlements with an
 *    article that weren't in already, and towns now under a reservoir.
 *  - Facts for every explorer place (public/atlas/explorer/<ST>.json): whether you can go
 *    (public land, tours only, private, only from the road, gone, or unknown, and why), when it was
 *    founded and emptied (or demolished), its population over the years, its Wikidata description,
 *    a picture of it (Wikimedia Commons), its English Wikipedia article, and whether it was a mining
 *    town or is underwater now.
 *  - public/atlas/explorer/access.json: just the access, for the map's rings (every explorer place).
 *
 *   node scripts/build-explorer.mjs            # fetch (or reuse raw-explorer/), write, then run the usual follow-ups
 *   RAW=dir node scripts/build-explorer.mjs    # where the raw Wikidata answers are kept
 *
 * Safe to re-run: ids are stable (Wikidata Q-ids), places already in the atlas are left alone, and a
 * new place on top of one already in its kind (or with the same name close by) is skipped. The
 * follow-ups (fix-atlas-data, build-catalog-index, build-us-places, build-category-badges) are run
 * at the end.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ATLAS = path.join(ROOT, "public", "atlas");
const RAW = path.resolve(process.env.RAW ?? path.join(ROOT, "raw-explorer"));
fs.mkdirSync(RAW, { recursive: true });
const UA = "TheAmericanAtlas/1.0 (https://github.com/lazarmarlin/the-american-atlas)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/** The kinds explorer mode shows. */
export const EXPLORER_KINDS = ["ghost", "ruins", "lost", "railtrail"];
const NEW_CATS = { ruins: "Ruins", lost: "Lost landmarks", railtrail: "Rail trails & old lines" };

// ---------------------------------------------------------------- Wikidata
async function sparql(name, query) {
  const file = path.join(RAW, `${name}.json`);
  if (fs.existsSync(file)) return readJson(file);
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch("https://query.wikidata.org/sparql?format=json", {
        method: "POST",
        headers: { "User-Agent": UA, Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const rows = (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
      fs.writeFileSync(file, JSON.stringify(rows));
      await sleep(1200);
      return rows;
    } catch (e) {
      console.warn(`  ${name}: try ${attempt} failed (${String(e.message ?? e).slice(0, 120)})`);
      await sleep(5000 * attempt);
    }
  }
  throw new Error(`Wikidata wouldn't answer ${name}`);
}

const qid = (uri) => String(uri ?? "").split("/").pop();
const year = (s) => {
  const m = /^(-?\d{1,4})-/.exec(String(s ?? ""));
  return m ? Number(m[1]) : null;
};
const point = (s) => {
  const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(s ?? "");
  return m ? [Number(m[2]), Number(m[1])] : [null, null];
};
const EN_LABEL = `OPTIONAL { ?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "en") }`;
const EXTRAS = `
  OPTIONAL { ?item wikibase:sitelinks ?sl . }
  OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc) = "en") }`;
const pick = (inner, extraFilter = "") => `
SELECT DISTINCT ?item ?itemLabel ?coord ?sl ?desc WHERE {
  ${inner}
  ?item wdt:P17 wd:Q30 ; wdt:P625 ?coord .
  ${EN_LABEL}
  ${EXTRAS}
  ${extraFilter}
}`;
const byLabel = (label) => `?cls rdfs:label "${label}"@en . ?item wdt:P31/wdt:P279* ?cls .`;
// Demolished (P576 on a building, a sports venue, a bridge) with articles in 3+ languages: the famous ones.
const lostOf = (root) => `
SELECT DISTINCT ?item ?itemLabel ?coord ?sl ?desc ?end WHERE {
  ?item wdt:P576 ?end ; wdt:P17 wd:Q30 ; wdt:P625 ?coord ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 3)
  ?item wdt:P31/wdt:P279* wd:${root} .
  ${EN_LABEL}
  OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc) = "en") }
}`;

console.log("Asking Wikidata…");
const found = {
  ruins: [...(await sparql("ruins", pick(`?item wdt:P31/wdt:P279* wd:Q109607 .`))), ...(await sparql("abandoned-village", pick(byLabel("abandoned village"))))],
  lost: [...(await sparql("lost-buildings", lostOf("Q41176"))), ...(await sparql("lost-venues", lostOf("Q1076486"))), ...(await sparql("lost-bridges", lostOf("Q12280")))],
  railtrail: [
    ...(await sparql("rail-trails", pick(byLabel("rail trail")))).map((r) => ({ ...r, trail: true })),
    ...(await sparql("abandoned-railways", pick(byLabel("abandoned railway")))),
  ],
  ghost: [
    ...(await sparql("former-settlements", pick(byLabel("former settlement"), `FILTER(BOUND(?sl) && ?sl >= 1) FILTER NOT EXISTS { ?item wdt:P31 wd:Q74047 }`))),
    ...(await sparql("submerged", pick(byLabel("submerged settlement")))).map((r) => ({ ...r, drowned: true })),
  ],
};
const drownedDesc = await sparql(
  "drowned-desc",
  pick(byLabel("former settlement"), `FILTER(BOUND(?desc) && REGEX(?desc, "flood|inundat|submerg|reservoir|underwater", "i"))`),
);
found.ghost.push(...drownedDesc.map((r) => ({ ...r, drowned: true })));

// ---------------------------------------------------------------- geometry (as scripts/import-places.mjs)
const statesGeo = readJson(path.join(ATLAS, "states.geojson"));
const STATES = statesGeo.features.map((f) => ({ abbr: f.properties.abbr, polys: f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates }));
const normLon = (abbr, lon) => (abbr === "AK" && lon > 0 ? lon - 360 : lon);
function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function stateOf(lon, lat) {
  for (const st of STATES) {
    const x = normLon(st.abbr, lon);
    for (const poly of st.polys) if (inRing(x, lat, poly[0]) && !poly.slice(1).some((hole) => inRing(x, lat, hole))) return st.abbr;
  }
  return null;
}
const milesApart = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
};
const normName = (s) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
const r5 = (n) => Math.round(n * 1e5) / 1e5;
const goodName = (name) => typeof name === "string" && name.trim().length >= 3 && !/^Q\d+$/.test(name) && !/^\d/.test(name) && !/^(the )?(ruins?|unnamed.*|abandoned railway|rail trail)$/i.test(name.trim());

// ---------------------------------------------------------------- the atlas
const places = {};
for (const st of STATES) places[st.abbr] = readJson(path.join(ATLAS, "places", `${st.abbr}.json`));
const existing = {};
for (const bundle of Object.values(places)) for (const [cat, rows] of Object.entries(bundle)) if (Array.isArray(rows)) (existing[cat] ??= []).push(...rows.filter((r) => r.lat != null));
const known = new Set(Object.values(places).flatMap((b) => Object.values(b).flatMap((rows) => (Array.isArray(rows) ? rows.map((r) => r.id) : []))));
const POINTS = { ghost: 15, ruins: 15, lost: 10, railtrail: 10 };

const added = {};
/** What the queries said about a place, by Q-id (a rail trail, a drowned town), added this run or an earlier one. */
const saidOf = new Map();
for (const rows of Object.values(found))
  for (const row of rows) {
    const q = qid(row.item);
    const cur = saidOf.get(q) ?? {};
    saidOf.set(q, { trail: cur.trail || row.trail || false, drowned: cur.drowned || row.drowned || false });
  }
function addPlace(cat, row) {
  const q = qid(row.item);
  const name = String(row.itemLabel ?? "").trim().replace(/\s+/g, " ");
  const [lat, lon] = point(row.coord);
  if (!/^Q\d+$/.test(q) || !goodName(name) || lat == null || !Number.isFinite(lat)) return false;
  const st = stateOf(lon, lat);
  if (!st) return false;
  const id = `p:${cat}:${st}:wd${q}`;
  // Already in, under this kind or (a ghost town) as one already.
  if (known.has(id)) return false;
  const key = normName(name);
  for (const other of [...(existing[cat] ?? []), ...(added[cat] ?? []).map((a) => a.row)]) {
    const d = milesApart({ lat, lon }, other);
    if (d <= 0.3 || (d <= 2 && normName(other.name) === key)) return false;
  }
  const out = { id, name, lat: r5(lat), lon: r5(lon), pts: POINTS[cat] };
  (added[cat] ??= []).push({ row: out, st });
  known.add(id);
  return true;
}
const log = {};
for (const [cat, rows] of Object.entries(found)) {
  const seen = new Set();
  for (const row of rows) {
    const q = qid(row.item);
    if (seen.has(q)) continue;
    seen.add(q);
    if (addPlace(cat, row)) log[cat] = (log[cat] ?? 0) + 1;
  }
}
console.log("New places:", JSON.stringify(log));
for (const [cat, list] of Object.entries(added))
  for (const { row, st } of list) {
    const rows = (places[st][cat] ??= []);
    if (!rows.some((r) => r.id === row.id)) rows.push(row);
  }
for (const bundle of Object.values(places)) for (const rows of Object.values(bundle)) if (Array.isArray(rows)) rows.sort((a, b) => a.name.localeCompare(b.name));
for (const [st, bundle] of Object.entries(places)) fs.writeFileSync(path.join(ATLAS, "places", `${st}.json`), JSON.stringify(bundle));

const meta = readJson(path.join(ATLAS, "meta.json"));
for (const [id, label] of Object.entries(NEW_CATS)) if (!meta.categories.some((c) => c.id === id)) meta.categories.push({ id, label, count: 0 });
fs.writeFileSync(path.join(ATLAS, "meta.json"), JSON.stringify(meta));

// ---------------------------------------------------------------- facts for every explorer place
const all = []; // { id, st, cat, name, q }
for (const [st, bundle] of Object.entries(places))
  for (const cat of EXPLORER_KINDS)
    for (const p of bundle[cat] ?? []) {
      const q = /wd(Q\d+)$/.exec(p.id)?.[1] ?? null;
      all.push({ id: p.id, st, cat, name: p.name, q });
    }
const qs = [...new Set(all.map((p) => p.q).filter(Boolean))];
console.log(`Facts for ${all.length} explorer places (${qs.length} on Wikidata)…`);
const chunks = [];
for (let i = 0; i < qs.length; i += 150) chunks.push(qs.slice(i, i + 150));
const basic = new Map();
const owners = new Map();
const pops = new Map();
let n = 0;
for (const chunk of chunks) {
  const values = chunk.map((q) => `wd:${q}`).join(" ");
  const tag = `${n++}`.padStart(3, "0");
  for (const r of await sparql(
    `facts-basic-${tag}-${chunk.length}`,
    `SELECT ?item ?desc ?img ?inc ?end ?gone ?article (GROUP_CONCAT(DISTINCT ?typeLabel; separator="|") AS ?types) WHERE {
      hint:Query hint:optimizer "None" .
      VALUES ?item { ${values} }
      OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc) = "en") }
      OPTIONAL { ?item wdt:P18 ?img . }
      OPTIONAL { ?item wdt:P571 ?inc . }
      OPTIONAL { ?item wdt:P576 ?end . }
      OPTIONAL { ?item wdt:P582 ?gone . }
      OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
      OPTIONAL { ?item wdt:P31 ?type . ?type rdfs:label ?typeLabel . FILTER(LANG(?typeLabel) = "en") }
    } GROUP BY ?item ?desc ?img ?inc ?end ?gone ?article`,
  )) {
    const q = qid(r.item);
    const cur = basic.get(q) ?? {};
    basic.set(q, {
      desc: cur.desc ?? r.desc,
      img: cur.img ?? (r.img ? decodeURIComponent(String(r.img).split("/Special:FilePath/").pop() ?? "") : undefined),
      inc: Math.min(cur.inc ?? 9999, year(r.inc) ?? 9999),
      end: Math.min(cur.end ?? 9999, year(r.end) ?? year(r.gone) ?? 9999),
      article: cur.article ?? (r.article ? decodeURIComponent(String(r.article).split("/wiki/").pop() ?? "").replace(/_/g, " ") : undefined),
      types: [cur.types, r.types].filter(Boolean).join("|"),
    });
  }
  for (const r of await sparql(
    `facts-owners-${tag}-${chunk.length}`,
    `SELECT ?item ?rel ?oLabel ?human ?firm WHERE {
      hint:Query hint:optimizer "None" .
      VALUES ?item { ${values} }
      { ?item wdt:P127 ?o . BIND("owner" AS ?rel) } UNION { ?item wdt:P137 ?o . BIND("operator" AS ?rel) }
      UNION { ?item wdt:P3018 ?o . BIND("area" AS ?rel) } UNION { ?item wdt:P1435 ?o . BIND("heritage" AS ?rel) }
      ?o rdfs:label ?oLabel . FILTER(LANG(?oLabel) = "en")
      OPTIONAL { ?o wdt:P31 wd:Q5 . BIND(true AS ?human) }
      OPTIONAL { ?o wdt:P31 ?ot . FILTER(?ot IN (wd:Q4830453, wd:Q783794, wd:Q891723, wd:Q6881511, wd:Q167037)) BIND(true AS ?firm) }
    }`,
  )) {
    const q = qid(r.item);
    const list = owners.get(q) ?? [];
    list.push({ rel: r.rel, label: r.oLabel, human: r.human === "true", firm: r.firm === "true" });
    owners.set(q, list);
  }
  for (const r of await sparql(
    `facts-pop-${tag}-${chunk.length}`,
    `SELECT ?item ?pop ?when WHERE {
      hint:Query hint:optimizer "None" .
      VALUES ?item { ${values} }
      ?item p:P1082 ?st . ?st ps:P1082 ?pop . OPTIONAL { ?st pq:P585 ?when . }
    }`,
  )) {
    const q = qid(r.item);
    const y = year(r.when);
    if (y == null) continue;
    const list = pops.get(q) ?? [];
    if (!list.some(([yy]) => yy === y)) list.push([y, Math.round(Number(r.pop))]);
    pops.set(q, list);
  }
}

// ---------------------------------------------------------------- can you go?
/**
 * Access, from who owns or runs it (and its name): public (public land: parks, the BLM, a forest, a
 * refuge, a rail trail), tours (a museum, a historical society: on set days or by tour), private
 * (a person or a company: look from the road), road (an old rail line, a drowned town: from a road
 * or the shore), gone (a lost landmark: where it stood), or check (nobody knows: look for signs).
 */
const PUBLIC_RE = /national park service|national park|national historic|national monument|national forest|forest service|bureau of land management|\bblm\b|wildlife refuge|state park|state historic|state historical park|state recreation|county park|city park|regional park|parks and recreation|department of natural resources|fish and wildlife|state forest|state land/i;
const TOURS_RE = /historical society|museum|foundation|heritage|preservation|trust|association|society|friends of/i;
const PRIVATE_RE = /\b(ranch|llc|inc\.?|company|corporation|corp\.?|family|estate)\b/i;
const NAME_PUBLIC_RE = /state (historic )?park|state historic site|national (historic|monument|park|recreation)|historic district|county park/i;
function accessOf(p, b, own, ex) {
  if (p.cat === "lost") return { a: "gone", w: b?.end && b.end < 9999 ? `Demolished in ${b.end}: you can stand where it stood.` : "Gone now: you can stand where it stood." };
  if (p.cat === "railtrail") {
    const trail = ex?.trail || /rail trail|trail/i.test(`${p.name} ${b?.types ?? ""}`);
    return trail ? { a: "public", w: "A rail trail: open to walk and bike." } : { a: "road", w: "An old rail line: much of it is private now. See it where roads cross." };
  }
  if (ex?.drowned || /flood|inundat|submerg|reservoir|underwater/i.test(b?.desc ?? "")) return { a: "road", w: "Under the water now: look out from the shore." };
  const land = (own ?? []).filter((o) => o.rel !== "heritage");
  const pub = land.find((o) => PUBLIC_RE.test(o.label));
  if (pub) return { a: "public", w: pub.rel === "area" ? `Part of ${pub.label}: open to visit (check its hours).` : `${pub.label} ${pub.rel === "operator" ? "runs" : "owns"} it: open to visit.`.replace(/^(.)/, (c) => c.toUpperCase()) };
  if (NAME_PUBLIC_RE.test(p.name)) return { a: "public", w: "It's a park: open to visit." };
  const tours = land.find((o) => TOURS_RE.test(o.label));
  if (tours) return { a: "tours", w: `${tours.label} looks after it: open on set days or by tour.` };
  const priv = land.find((o) => o.human || o.firm || PRIVATE_RE.test(o.label));
  if (priv) return { a: "private", w: "Private land: look from the road, and don't go in without permission." };
  return { a: "check", w: "Who owns it isn't known. Many ghost towns sit on private land: look for signs, and ask locally." };
}

// Parks (state and national) and reservations drawn on the map: a ghost town inside one.
const areasOf = (file) =>
  readJson(path.join(ATLAS, "overlays", file)).features.map((f) => {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    let w = 180, e = -180, s = 90, n = -90;
    for (const poly of polys) for (const [x, y] of poly[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    return { name: f.properties.name, polys, box: [w, s, e, n] };
  });
const PARKS = areasOf("parks.geojson");
const RESERVATIONS = areasOf("reservations.geojson");
function insideOf(areas, lat, lon) {
  for (const a of areas) {
    const [w, s, e, n] = a.box;
    if (lon < w || lon > e || lat < s || lat > n) continue;
    for (const poly of a.polys) if (inRing(lon, lat, poly[0]) && !poly.slice(1).some((hole) => inRing(lon, lat, hole))) return a.name;
  }
  return null;
}
const pointOf = new Map();
for (const bundle of Object.values(places)) for (const cat of EXPLORER_KINDS) for (const p of bundle[cat] ?? []) pointOf.set(p.id, p);
/** Unknown from Wikidata: inside a park it's public; on a reservation, ask the tribe. */
function byArea(p, got) {
  if (got.a !== "check") return got;
  const at = pointOf.get(p.id);
  if (!at || at.lat == null) return got;
  const park = insideOf(PARKS, at.lat, at.lon);
  if (park) return { a: "public", w: `Inside ${park}: open to visit (check the park's hours).` };
  const res = insideOf(RESERVATIONS, at.lat, at.lon);
  if (res) return { a: "private", w: `On tribal land (${res}): ask the tribe before you visit.` };
  return got;
}

const MINE_RE = /\bmin(e|es|ing)\b|gold rush|silver|copper|coal|boom ?town|lead|quicksilver/i;
const byState = {};
const access = {};
for (const p of all) {
  const b = p.q ? basic.get(p.q) : undefined;
  const own = p.q ? owners.get(p.q) : undefined;
  const ex = p.q ? saidOf.get(p.q) : undefined;
  const { a, w } = byArea(p, accessOf(p, b, own, ex));
  access[p.id] = a;
  const facts = { a, w };
  if (b?.desc) facts.d = b.desc;
  if (b?.inc && b.inc < 9999 && b.inc > 1500) facts.y0 = b.inc;
  if (b?.end && b.end < 9999 && b.end > 1500) facts.y1 = b.end;
  const pop = (p.q ? pops.get(p.q) : undefined)?.filter(([y]) => y >= 1790).sort((x, y) => x[0] - y[0]);
  // A population over the years: two counts at least, one of them not zero.
  if (pop && pop.length >= 2 && pop.some(([, n]) => n > 0)) facts.pop = pop.length > 10 ? pop.filter((_, i) => i % Math.ceil(pop.length / 10) === 0 || i === pop.length - 1) : pop;
  if (b?.img) facts.img = b.img;
  if (b?.article) facts.wp = b.article;
  if (ex?.drowned || a === "road" && p.cat === "ghost") facts.drowned = 1;
  if (p.cat === "ghost" && MINE_RE.test(`${b?.desc ?? ""} ${b?.types ?? ""}`)) facts.mine = 1;
  (byState[p.st] ??= {})[p.id] = facts;
}
const OUT = path.join(ATLAS, "explorer");
fs.mkdirSync(OUT, { recursive: true });
// Abandoned buildings (scripts/build-derelict.mjs) live in the same files: keep them.
const keepDerelict = (file) => (fs.existsSync(file) ? Object.fromEntries(Object.entries(readJson(file)).filter(([id]) => id.startsWith("p:derelict:"))) : {});
for (const st of new Set([...Object.keys(byState), ...fs.readdirSync(OUT).filter((f) => /^[A-Z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2))]))
  fs.writeFileSync(path.join(OUT, `${st}.json`), JSON.stringify({ ...(byState[st] ?? {}), ...keepDerelict(path.join(OUT, `${st}.json`)) }));
fs.writeFileSync(path.join(OUT, "access.json"), JSON.stringify({ ...access, ...keepDerelict(path.join(OUT, "access.json")) }));
const tally = {};
for (const a of Object.values(access)) tally[a] = (tally[a] ?? 0) + 1;
console.log("Access:", JSON.stringify(tally));
const withPop = all.filter((p) => byState[p.st]?.[p.id]?.pop).length;
const withImg = all.filter((p) => byState[p.st]?.[p.id]?.img).length;
console.log(`With a population history: ${withPop}; with a picture: ${withImg}`);

// ---------------------------------------------------------------- the usual follow-ups
if (!process.argv.includes("--no-follow")) {
  for (const script of ["fix-atlas-data.mjs", "build-catalog-index.mjs", "build-us-places.mjs", "build-category-badges.mjs"]) {
    console.log(`→ ${script}`);
    execFileSync(process.execPath, [path.join(ROOT, "scripts", script)], { stdio: "inherit", cwd: ROOT });
  }
}
