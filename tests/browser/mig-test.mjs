import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
const db = new PGlite();
const dir = "./migrations";
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const fix = "0047_cryptid_ids.sql";
for (const f of files.filter((f) => f !== fix)) { try { await db.exec(readFileSync(`${dir}/${f}`, "utf8")); } catch (e) { console.log("skip", f, String(e.message).slice(0, 80)); } }
const add = (id, kind, lat, lon) => db.query(`insert into cryptid_specimens (id, user_id, kind, spot_id, spot_name, spot_kind, state, county, lat, lon, win, traits, notable) values ($1,'u',$2,$1,'s','woods','CA','',$3,$4,1,'{}'::jsonb,null)`, [id, kind, lat, lon]);
await add("a", "bigfoot", 41.2400, -123.6510);        // at Bluff Creek, caught after the catalog: the legendary
await add("b", "bigfoot", 47.5, -121.7);               // Washington: an old regional Bigfoot catch
await add("c", "bigfoot-wa-or-ca-id", 45.4, -122.1);   // regional, caught after the catalog
await add("d", "jackalope-wy-co-ne-sd-tx", 42.8, -105.4);
await add("e", "mothman", 38.84, -82.13);
await db.exec(readFileSync(`${dir}/${fix}`, "utf8"));
const rows = (await db.query("select id, kind from cryptid_specimens order by id")).rows;
const want = { a: "bigfoot-bluff-creek", b: "bigfoot", c: "bigfoot", d: "jackalope-wild", e: "mothman" };
let ok = true; for (const r of rows) { const good = want[r.id] === r.kind; ok &&= good; console.log(good ? "PASS" : "FAIL", r.id, r.kind); }
await db.exec(readFileSync(`${dir}/${fix}`, "utf8"));
const again = (await db.query("select id, kind from cryptid_specimens order by id")).rows;
console.log(JSON.stringify(again) === JSON.stringify(rows) ? "PASS running it twice changes nothing" : "FAIL second run");
console.log(ok ? "ALL PASS" : "FAILED");
