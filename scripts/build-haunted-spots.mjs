// Ghost towns as Cryptid Hunt spots, by z10 hunt tile: src/lib/haunted-spots.json.
// At night they're haunted (cryptids.ts spawnsFor). Run after build-explorer.mjs.
import fs from "node:fs";
const towns = JSON.parse(fs.readFileSync("public/atlas/us/ghost.json", "utf8"));
const n = 2 ** 10;
const tileOf = (lat, lon) => {
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return `${x}/${y}`;
};
const out = {};
for (const [id, name, , lat, lon] of towns) {
  if (typeof lat !== "number" || typeof lon !== "number") continue;
  (out[tileOf(lat, lon)] ??= []).push([id, name, +lat.toFixed(5), +lon.toFixed(5)]);
}
fs.writeFileSync("src/lib/haunted-spots.json", JSON.stringify(out));
console.log(Object.keys(out).length, "tiles,", towns.length, "ghost towns");
