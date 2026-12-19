// Pickup reach: a big store's ring is its whole building (looked up from its outline on OpenStreetMap),
// so you can pick up anywhere inside it; a small place stays 100 feet. Over 15 mph (said by the phone,
// or worked out from where the pickup started and finished) is refused. The ring shows on the map.
import http from "node:http";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 44.8712 + Math.random() * 0.05, lon: -91.402 - Math.random() * 0.05 };
const ftN = (feet) => feet / 364000;
const ftE = (feet) => feet / (364000 * Math.cos((HOME.lat * Math.PI) / 180));
const STORE = { lat: +(HOME.lat + ftN(2000)).toFixed(5), lon: +HOME.lon.toFixed(5) };
const SHOP = { lat: +(HOME.lat - ftN(2000)).toFixed(5), lon: +HOME.lon.toFixed(5) };

// Stand-in Overpass: around the big store, its 400 × 300 ft building (and a mall around it); anywhere else, nothing.
let asked = 0;
const osm = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    const q = decodeURIComponent(new URLSearchParams(body).get("data") ?? "");
    const m = /around:\d+,([-\d.]+),([-\d.]+)/.exec(q);
    const els = [];
    if (m) {
      asked++;
      const lat = Number(m[1]), lon = Number(m[2]);
      if (Math.abs(lat - STORE.lat) < 1e-6) {
        const box = (w, h) => [[-1, -1], [-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => ({ lat: lat + a * ftN(h / 2), lon: lon + b * ftE(w / 2) }));
        els.push({ type: "way", id: 900, tags: { building: "retail" }, geometry: box(400, 300) });
        els.push({ type: "way", id: 901, tags: { building: "retail" }, geometry: box(1400, 1000) });
      }
    }
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ elements: els }));
  });
});
await new Promise((r) => osm.listen(8099, "127.0.0.1", r));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: STORE.lat - ftN(200), longitude: STORE.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "shopper" }) }), `reach-${Date.now().toString(36)}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) } } }, [mod, fn, data]);
const H = "/src/lib/hunt.ts";

const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const stamp = Date.now() % 1e6;
const BIG = `osm:n${7000000 + stamp}`, BIG2 = `osm:n${7100000 + stamp}`, SMALL = `osm:n${8000000 + stamp}`;
const spots = [[`osm:n${9000000 + stamp}`, "park", "Park", +HOME.lat.toFixed(5), +HOME.lon.toFixed(5)]];
const supplies = [[BIG, "plaster-kit", "Big Box Hardware", STORE.lat, STORE.lon], [BIG2, "trail-cam", "Big Box Hardware", STORE.lat, STORE.lon], [SMALL, "binoculars", "Little Visitor Center", SHOP.lat, SHOP.lon]];
check("seed (dev)", !(await call(H, "devHuntSpots", { tile, spots, supplies })).err);

// 1. Reach: the big store's whole building (to its far corner, 250 ft); the small one stays 100.
const reach = await call(H, "supplyReach", { tile, ids: [BIG, SMALL] });
check("the big store reaches its whole building (about 250 ft)", Math.abs((reach.ok?.[BIG] ?? 0) - 250) <= 3, reach);
check("the small place: 100 ft", reach.ok?.[SMALL] === 100, reach);
const before = asked;
const again = await call(H, "supplyReach", { tile, ids: [BIG, SMALL] });
check("kept: not looked up again", asked === before && again.ok?.[BIG] === reach.ok?.[BIG], { asked, before });

// 2. Inside the big store, 200 ft from its dot: you can pick up. 200 ft from the small place: no.
const at = (dy, place = STORE) => ({ tile, lat: place.lat + ftN(dy), lon: place.lon, accuracy: 8 });
const small = await call(H, "pickUp", { ...at(-200, SHOP), supply: SMALL, phase: "start" });
check("200 ft from a small place: get closer", /closer/i.test(small.err ?? ""), small);
const fast = await call(H, "pickUp", { ...at(-200), supply: BIG, phase: "start", mph: 28 });
check("going 28 mph: slow down", /Slow down/.test(fast.err ?? ""), fast);
const start = await call(H, "pickUp", { ...at(-240), supply: BIG, phase: "start", mph: 2 });
check("just inside the far wall of the big store: started", start.ok?.startedAt > 0, start);
await page.waitForTimeout(20_500);
const dash = await call(H, "pickUp", { ...at(240), supply: BIG, phase: "finish", mph: 3 });
check("480 ft across the store in 20 seconds (16 mph): slow down", /Slow down/.test(dash.err ?? ""), dash);
const outside = await call(H, "pickUp", { ...at(-330), supply: BIG, phase: "start" });
check("outside the ring (330 ft): get closer", /closer/i.test(outside.err ?? ""), outside);
await call(H, "pickUp", { ...at(200), supply: BIG, phase: "start", mph: 1 });
await page.waitForTimeout(20_500);
const got = await call(H, "pickUp", { ...at(210), supply: BIG, phase: "finish", mph: 1 });
check("stayed inside 20 seconds, walking: picked up", (got.ok?.items ?? []).includes("gear:plaster-kit"), got);

// 3. In the app, standing in the store 200 ft from its dot (its other counter, not picked yet):
// the ring is on the map and there's a Pick up button.
await page.evaluate(() => localStorage.removeItem("hunt-reach"));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(9000);
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("hunt-reach") ?? "{}"));
check("the phone asks for and keeps the reach", Math.abs((kept[BIG2] ?? 0) - 250) <= 3, kept);
const ring = await page.evaluate((id) => { const m = window.__atlasMap; if (!m?.getLayer("hunt-reach")) return null; const f = m.getSource("hunt-marks").serialize().data.features.find((x) => x.properties.id === `sup:${id}`); return f ? f.properties.r10 : null; }, BIG2);
check("its ring is on the map (the hunt-reach layer, sized for 250 ft)", ring > 0, ring);
check("200 ft from the dot, inside the building: Pick up", (await page.getByRole("button", { name: "Pick up" }).count()) >= 1, await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText().catch(() => ""));
await page.screenshot({ path: "tests/browser/.run/sc/reach-hunt.png" });

check("no page errors", !errs.length, errs);
await browser.close(); osm.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
