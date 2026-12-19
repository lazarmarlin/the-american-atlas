// Cryptid Hunt gear and bait: supply places in the tile file, 20-second pickups (server-checked),
// gear needed and used up on a catch, food places hand out regional bait, bait calls a creature.
import http from "node:http";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 700)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const ft = (feet, north = true) => feet / 364000 * (north ? 1 : 1 / Math.cos(HOME.lat * Math.PI / 180));

// Stand-in Overpass: a park, a fire station (moved to the park), a visitor center, a hardware store, a school-side diner (dropped), restaurants.
const osm = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    if (req.method === "GET") body = "data=" + encodeURIComponent(new URL(req.url, "http://x").searchParams.get("data") ?? "");
    const q = decodeURIComponent(new URLSearchParams(body).get("data") ?? "");
    const m = /bbox:([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/.exec(q);
    const [s0, w0, n0, e0] = m ? m.slice(1).map(Number) : [0, 0, 0, 0];
    const c = { lat: (s0 + n0) / 2, lon: (w0 + e0) / 2 };
    const els = [
      { type: "way", id: 1, center: { lat: c.lat, lon: c.lon }, tags: { leisure: "park", name: "Town Park" } },
      { type: "node", id: 2, lat: c.lat + 400 / 364000, lon: c.lon, tags: { amenity: "fire_station", name: "Station 3" } },
      { type: "node", id: 3, lat: c.lat + 0.01, lon: c.lon, tags: { tourism: "information", information: "office", name: "Visitor Center" } },
      { type: "node", id: 4, lat: c.lat - 0.01, lon: c.lon, tags: { shop: "hardware", name: "Ace" } },
      { type: "node", id: 5, lat: c.lat + 0.02, lon: c.lon, tags: { amenity: "school", name: "School" } },
      { type: "node", id: 6, lat: c.lat + 0.02 + 100 / 364000, lon: c.lon, tags: { amenity: "restaurant", name: "School Diner" } },
      { type: "node", id: 7, lat: c.lat - 0.02, lon: c.lon, tags: { amenity: "restaurant", name: "Supper Club" } },
      { type: "node", id: 8, lat: c.lat - 0.02 + 50 / 364000, lon: c.lon, tags: { amenity: "cafe", name: "Too Close Cafe" } },
      { type: "node", id: 9, lat: c.lat + 0.3, lon: c.lon + 0.3, tags: { power: "plant", name: "Far Plant" } },
    ];
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ elements: els }));
  });
});
await new Promise((r) => osm.listen(8099, "127.0.0.1", r));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "gearhead" }) }), `gear-${Date.now().toString(36)}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) } } }, [mod, fn, data]);
const H = "/src/lib/hunt.ts";
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const spots = [["osm:n100001", "woods", "Spot", +(HOME.lat + ft(900)).toFixed(5), HOME.lon]];
const supplies = [["osm:n400123", "flour", "Serafin's Food Market", +(HOME.lat + ft(300)).toFixed(5), +(HOME.lon + ft(300, false)).toFixed(5)], ["osm:n300123", "binoculars", "Visitor Center", +(HOME.lat - ft(400)).toFixed(5), HOME.lon]];
check("seed (dev)", !(await call(H, "devHuntSpots", { tile, spots, supplies })).err);
await ctx.route(/google\.com\/maps/, (r) => r.fulfill({ contentType: "text/html", body: "<p>maps</p>" }));
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(6000);
// Zoom in on a supply dot and tap it.
console.log(await page.evaluate(() => { const m = window.__atlasMap; const s = m?.getSource("hunt-marks"); return s ? s.serialize().data.features.map((f) => f.properties.kind + ":" + (f.properties.name ?? "")).slice(0, 20) : "no source " + !!m; }), (await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText().catch(() => "")).slice(0, 300));
const dot = await page.evaluate(async () => {
  const m = window.__atlasMap;
  const f = m?.getSource("hunt-marks")?.serialize().data.features.find((f) => f.properties.name === "Serafin's Food Market" && ["gear", "food"].includes(f.properties.kind));
  if (!f) return null;
  m.jumpTo({ center: f.geometry.coordinates, zoom: 16.5 });
  await new Promise((r) => setTimeout(r, 1500));
  const p = m.project(f.geometry.coordinates);
  const box = m.getCanvas().getBoundingClientRect();
  return { name: f.properties.name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], x: box.left + p.x, y: box.top + p.y };
});
check("supply dots carry the place's name", dot && dot.name, dot);
const pop = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await page.mouse.click(dot.x, dot.y);
const p2 = await pop;
const url = p2 ? decodeURIComponent(p2.url()) : null;
check("tapping a supply dot opens Google Maps at that place", url && url.startsWith("https://www.google.com/maps/search/?api=1&query=") && url.includes(dot.name) && url.includes(dot.lat.toFixed(6)) && url.includes(dot.lon.toFixed(6)), { url, dot });
// Tapping empty map doesn't.
const pop2 = ctx.waitForEvent("page", { timeout: 3000 }).catch(() => null);
await page.mouse.click(dot.x + 120, dot.y + 160);
check("tapping elsewhere doesn't", !(await pop2));
await page.screenshot({ path: "tests/browser/.run/sc/dot-maps.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close(); osm.close();
