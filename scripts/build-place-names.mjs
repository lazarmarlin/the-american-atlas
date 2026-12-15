#!/usr/bin/env node
/**
 * Builds src/lib/place-names.json: every place name the chat word games accept (Word chain's
 * places, the word grid's double points): the states, every city and town in the atlas, and the
 * counties (without "County", "Parish" and the like). Re-run after the atlas changes:
 *
 *   node scripts/build-place-names.mjs
 *
 * One list of names; the games match them on letters only ("St. Louis" = "saint louis" too).
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ATLAS = path.join(ROOT, "public", "atlas");
const names = new Map();
const keyOf = (name) => name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\bst\.? /g, "saint ").replace(/\bft\.? /g, "fort ").replace(/\bmt\.? /g, "mount ").replace(/[^a-z]/g, "");
const add = (name) => {
  const clean = name.trim();
  const key = keyOf(clean);
  if (key.length >= 3 && !names.has(key)) names.set(key, clean);
};

for (const st of JSON.parse(fs.readFileSync(path.join(ATLAS, "meta.json"), "utf8")).states) add(st.name);
const csv = fs.readFileSync(path.join(ATLAS, "towns-cities.csv"), "utf8").trim().split("\n").slice(1);
for (const line of csv) {
  const name = line.startsWith('"') ? line.slice(1, line.indexOf('"', 1)) : line.slice(0, line.indexOf(","));
  add(name);
}
const counties = JSON.parse(fs.readFileSync(path.join(ATLAS, "counties.geojson"), "utf8")).features;
for (const f of counties) add(f.properties.name.replace(/ (County|Parish|Borough|Census Area|Municipality|City and Borough|Municipio)$/i, ""));

const list = [...names.values()].sort((a, b) => a.localeCompare(b));
fs.writeFileSync(path.join(ROOT, "src", "lib", "place-names.json"), JSON.stringify(list));
console.log(`${list.length} place names`);
