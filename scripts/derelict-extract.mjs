#!/usr/bin/env node
/**
 * Abandoned buildings from a Geofabrik extract (filtered by osmium in
 * .github/workflows/fetch-derelict.yml): one JSON array of
 * [osm id, name, lat, lon, tags] with only the tags scripts/build-derelict.mjs needs.
 *
 *   node scripts/derelict-extract.mjs derelict.geojsonseq out.json
 */
import fs from "node:fs";
import readline from "node:readline";

const [file, out] = process.argv.slice(2);
const KEEP = /^(disused|abandoned)(:|$)|^(building|historic|ruins|access|ownership|amenity|tourism|leisure|man_made|shop|industrial|start_date|end_date|wikidata|wikipedia|operator|heritage|description)$/;

function center(geom) {
  if (geom.type === "Point") return geom.coordinates;
  const pts = [];
  const walk = (c) => (typeof c[0] === "number" ? pts.push(c) : c.forEach(walk));
  if (geom.type === "Polygon") walk(geom.coordinates[0]);
  else if (geom.type === "MultiPolygon") geom.coordinates.forEach((p) => walk(p[0]));
  else walk(geom.coordinates);
  if (!pts.length) return null;
  let x = 0, y = 0;
  for (const [a, b] of pts) { x += a; y += b; }
  return [x / pts.length, y / pts.length];
}

const rows = [];
const seen = new Set();
const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
for await (let line of rl) {
  if (line.charCodeAt(0) === 30) line = line.slice(1);
  line = line.trim();
  if (!line) continue;
  let f;
  try {
    f = JSON.parse(line);
  } catch {
    continue;
  }
  const t = f.properties ?? {};
  const name = (t.name ?? "").trim();
  if (!name) continue;
  // Old streets and rail lines aren't buildings.
  if (t.highway || t["abandoned:highway"] || t["disused:highway"] || t["abandoned:railway"] || t["disused:railway"] || t.railway) continue;
  const id = `${String(t["@type"] ?? "n")[0]}${t["@id"]}`;
  if (seen.has(id)) continue;
  const c = center(f.geometry ?? { type: "Point", coordinates: [] });
  if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
  seen.add(id);
  const tags = {};
  for (const [k, v] of Object.entries(t)) if (KEEP.test(k)) tags[k] = String(v).slice(0, 200);
  rows.push([id, name.slice(0, 120), Math.round(c[1] * 1e5) / 1e5, Math.round(c[0] * 1e5) / 1e5, tags]);
}
fs.writeFileSync(out, JSON.stringify(rows));
console.log(`${rows.length} named places → ${out}`);
