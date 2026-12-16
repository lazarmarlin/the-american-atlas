#!/usr/bin/env node
/**
 * Builds src/lib/catalog/*.json (one file per state) from the static atlas in public/atlas.
 *
 * The server uses it to look up the real name, category, state(s), road
 * system and points of every place a user saves, so none of those can be set
 * by the browser. Re-run after any change to public/atlas (the build does it
 * automatically):
 *
 *   node scripts/build-catalog-index.mjs          # write the index
 *   node scripts/build-catalog-index.mjs --check  # exit 1 if it is out of date
 *
 * Format of each file: { v: 2, groups: { "<category>|<sys>|<id prefix>": [[rest of id, name, pts, states?], ...] } }
 * `states` is there only when it isn't just the state in the id: a multi-state
 * drive lists every state it's under, in the one file its id names.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ATLAS = path.join(ROOT, "public", "atlas");
const OUT = path.join(ROOT, "src", "lib", "catalog");

/** Which file a place's id is in: its state (p:park:KS:…, r:KS:…, state:KS), or c<FIPS> for a county. Matches catalog.server.ts. */
function shardOf(id) {
  const parts = id.split(":");
  if (parts[0] === "state") return parts[1];
  if (parts[0] === "county") return `c${parts[1].slice(0, 2)}`;
  if (parts[0] === "r") return parts[1];
  if (parts[0] === "p") return parts[2];
  throw new Error(`catalog: no file for ${id}`);
}

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ATLAS, file), "utf8"));
const groups = {};
const prefixFor = (category, state, sys) =>
  category === "state"
    ? "state:"
    : category === "county"
      ? "county:"
      : category === "route"
        ? `r:${state}:${sys}:`
        : `p:${category}:${state}:`;
const add = (category, state, sys, row) => {
  const key = `${category}|${state}|${sys}`;
  const group = (groups[key] ??= { prefix: prefixFor(category, state, sys), rows: [] });
  const id = row.id.startsWith(group.prefix) ? row.id.slice(group.prefix.length) : `=${row.id}`;
  group.rows.push([id, row.name, row.pts]);
};

const meta = readJson("meta.json");
const ALSO = path.join(ROOT, "src", "lib", "register-also.json");
const also = fs.existsSync(ALSO) ? JSON.parse(fs.readFileSync(ALSO, "utf8")) : {};
for (const st of meta.states) {
  // Matches stateToMark() in src/lib/nearby.ts.
  add("state", st.abbr, "", { id: `state:${st.abbr}`, name: st.name, pts: 50 });

  const bundle = readJson(`places/${st.abbr}.json`);
  for (const [category, rows] of Object.entries(bundle)) {
    if (category === "county") continue;
    // Matches placeToMark() in src/lib/nearby.ts.
    const sys = category === "drive" ? "PK" : "";
    for (const row of rows) {
      add(category, st.abbr, sys, row);
      // A Register listing merged into this place (scripts/fix-atlas-data.mjs)
      // still resolves, to this place, for anyone who saved it before.
      if (also[row.id]) add(category, st.abbr, sys, { ...row, id: also[row.id] });
    }
  }

  // Matches countyToMark() in src/lib/counties.ts (always 10 points).
  for (const row of readJson(`counties/${st.abbr}.json`))
    add("county", st.abbr, "", { ...row, pts: 10 });

  // Matches roadToMark() in src/lib/nearby.ts.
  for (const road of readJson(`roads/${st.abbr}.json`)) add("route", st.abbr, road.sys, road);
}

for (const { rows } of Object.values(groups))
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

// Every place, merged the way the server reads it: the first listing gives the name, category,
// road system and points; later ones (other states of a multi-state drive) add their state.
const byId = new Map();
for (const key of Object.keys(groups).sort()) {
  const [category, state, sys] = key.split("|");
  const group = groups[key];
  for (const [raw, name, pts] of group.rows) {
    const id = raw.startsWith("=") ? raw.slice(1) : group.prefix + raw;
    const hit = byId.get(id);
    if (hit) {
      if (!hit[4].includes(state)) hit[4].push(state);
      continue;
    }
    byId.set(id, [name, pts, category, sys, [state]]);
  }
}

// One small file per state (counties by their FIPS state code), so the server reads only the
// state a place is in, not every place in the country, when it starts up.
const shards = {};
for (const [id, [name, pts, category, sys, states]] of byId) {
  const cut = id.lastIndexOf(":") + 1;
  const groupKey = `${category}|${sys}|${id.slice(0, cut)}`;
  const row = [id.slice(cut), name, pts];
  // The state(s) it's listed under, only when that's not just the one in its id.
  if (!(states.length === 1 && id.split(":").find((part) => /^[A-Z]{2}$/.test(part)) === states[0])) row.push(states);
  ((shards[shardOf(id)] ??= {})[groupKey] ??= []).push(row);
}
const files = Object.fromEntries(
  Object.keys(shards)
    .sort()
    .map((key) => {
      const groups = Object.fromEntries(Object.entries(shards[key]).sort(([a], [b]) => (a < b ? -1 : 1)));
      for (const rows of Object.values(groups)) rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      return [`${key}.json`, JSON.stringify({ v: 2, groups })];
    }),
);

// A fingerprint of the whole catalog: saved places synced to a phone are sent again in full when
// it changes (a place's name, points or category may have changed with it). See marks.ts syncMarks.
const STAMP_FILE = path.join(ROOT, "src", "lib", "catalog-stamp.ts");
const stamp = crypto.createHash("sha1").update(Object.entries(files).map(([f, t]) => f + t).join("\n")).digest("hex").slice(0, 12);
const stampText = `// Generated by scripts/build-catalog-index.mjs: changes whenever the catalog does.\nexport const CATALOG_STAMP = "${stamp}";\n`;

const count = byId.size;
const existing = fs.existsSync(OUT) ? fs.readdirSync(OUT).filter((f) => f.endsWith(".json")) : [];
const stale = existing.filter((f) => !(f in files));
const changed = Object.entries(files).filter(([f, text]) => !fs.existsSync(path.join(OUT, f)) || fs.readFileSync(path.join(OUT, f), "utf8") !== text);
if (process.argv.includes("--check")) {
  if (changed.length || stale.length || !fs.existsSync(STAMP_FILE) || fs.readFileSync(STAMP_FILE, "utf8") !== stampText) {
    console.error("src/lib/catalog/ is out of date — run: node scripts/build-catalog-index.mjs");
    process.exit(1);
  }
  console.log(`catalog index up to date (${count} places, ${existing.length} files)`);
} else {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [f, text] of changed) fs.writeFileSync(path.join(OUT, f), text);
  for (const f of stale) fs.rmSync(path.join(OUT, f));
  fs.writeFileSync(STAMP_FILE, stampText);
  console.log(`catalog index: ${count} places in ${Object.keys(files).length} files (${changed.length} written, ${stale.length} removed)`);
}
