// Nationwide lists, one per kind of place (public/atlas/us/<kind>.json), from the state bundles
// (public/atlas/places/<ST>.json): what the Place finder board searches when you look across the
// whole country (src/lib/place-search.ts). Each row: [id, name, state, lat, lon, points], with the
// id's usual "p:<kind>:<ST>:" left off (a "!" in front marks an id written out in full).
// Run after the atlas data changes: node scripts/build-us-places.mjs
import fs from "node:fs";
import path from "node:path";

const dir = "public/atlas/places";
const out = "public/atlas/us";
const byKind = new Map();
for (const file of fs.readdirSync(dir).filter((f) => /^[A-Z]{2}\.json$/.test(f)).sort()) {
  const st = file.slice(0, 2);
  const bundle = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  for (const [kind, rows] of Object.entries(bundle)) {
    if (kind === "road" || kind === "county" || !Array.isArray(rows)) continue;
    const list = byKind.get(kind) ?? [];
    for (const p of rows) {
      if (p.lat == null || p.lon == null) continue;
      const prefix = `p:${kind}:${st}:`;
      const id = p.id.startsWith(prefix) ? p.id.slice(prefix.length) : `!${p.id}`;
      list.push([id, p.name, st, Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5, p.pts || 0]);
    }
    byKind.set(kind, list);
  }
}
fs.mkdirSync(out, { recursive: true });
let total = 0;
for (const [kind, list] of byKind) {
  list.sort((a, b) => b[5] - a[5] || a[1].localeCompare(b[1]));
  fs.writeFileSync(path.join(out, `${kind}.json`), JSON.stringify(list));
  total += list.length;
}
console.log(`${byKind.size} kinds, ${total} places`);
