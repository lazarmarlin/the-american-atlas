// Map layers: the Layers chip picks the map, satellite (USGS photos) or terrain (shaded hills), under the
// roads and names; 3D raises the ground and tilts the map; the pick is kept. Real map tiles (no stand-in),
// so the layer order is checked against the real style.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const tiles = { usgs: 0, dem: 0 };
ctx.on("requestfinished", (req) => { const u = req.url(); if (u.includes("nationalmap.gov")) tiles.usgs++; if (u.includes("elevation-tiles-prod")) tiles.dem++; });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "mapper" }) }), `mapper-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(6000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
// Zoom in on Zion (hills, and photos worth looking at).
await page.evaluate(() => window.__atlasMap?.jumpTo({ center: [-112.95, 37.25], zoom: 12 }));
await page.waitForTimeout(2500);
const state = () => page.evaluate(() => {
  const m = window.__atlasMap; const ids = m.getStyle().layers.map((l) => l.id);
  const vis = (id) => (m.getLayer(id) ? m.getLayoutProperty(id, "visibility") !== "none" : false);
  const firstRoad = m.getStyle().layers.findIndex((l) => l["source-layer"] === "transportation");
  const firstLabel = m.getStyle().layers.findIndex((l) => l.type === "symbol");
  return { sat: vis("atlas-sat"), hill: vis("atlas-hill"), satAt: ids.indexOf("atlas-sat"), hillAt: ids.indexOf("atlas-hill"), firstRoad, firstLabel, terrain: !!m.getTerrain(), pitch: Math.round(m.getPitch()) };
});
const chip = page.getByRole("button", { name: /^(Layers|Satellite|Terrain)$/ });
check("a Layers chip on the map", (await chip.count()) === 1);
await chip.click(); await page.waitForTimeout(400);
const picker = page.getByRole("dialog", { name: "Map layers" });
check("…opens Map, Satellite, Terrain and 3D", (await picker.getByRole("radio").count()) === 3 && (await picker.getByRole("switch", { name: "3D" }).isDisabled()));
await picker.getByRole("radio", { name: /Satellite/ }).click(); await page.waitForTimeout(5000);
let s = await state();
check("satellite: the photos are on", s.sat && !s.hill, s);
check("…under the roads and the names", s.satAt >= 0 && s.satAt < s.firstRoad && s.satAt < s.firstLabel, s);
check("…from USGS", tiles.usgs > 0, tiles);
check("the chip says Satellite, and the credit too", (await page.getByRole("button", { name: "Satellite", exact: true }).count()) >= 1 && /Imagery: USGS/.test(await page.locator("body").innerText()));
await page.screenshot({ path: "tests/browser/.run/sc/map-satellite.png" });
await picker.getByRole("radio", { name: /Terrain/ }).click(); await page.waitForTimeout(5000);
s = await state();
check("terrain: shaded hills instead", s.hill && !s.sat && s.hillAt < s.firstRoad, s);
check("…from the elevation tiles", tiles.dem > 0, tiles);
await page.screenshot({ path: "tests/browser/.run/sc/map-terrain.png" });
await picker.getByRole("switch", { name: "3D" }).check(); await page.waitForTimeout(3000);
s = await state();
check("3D: the ground raised and the map tilted", s.terrain && s.pitch >= 40, s);
await page.screenshot({ path: "tests/browser/.run/sc/map-3d.png" });
await page.reload(); await page.waitForTimeout(8000);
s = await state();
check("kept after a reload: terrain in 3D", s.hill && s.terrain, s);
await page.getByRole("button", { name: "Terrain", exact: true }).click(); await page.waitForTimeout(400);
await page.getByRole("dialog", { name: "Map layers" }).getByRole("radio", { name: /^Map/ }).click(); await page.waitForTimeout(2000);
s = await state();
check("back to the map: no photos, no hills, flat again", !s.sat && !s.hill && !s.terrain && s.pitch === 0, s);
check("no page errors", !errs.length, errs);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
