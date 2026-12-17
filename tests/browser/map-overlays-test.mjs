// Map layers, on top: weather radar (NOAA NEXRAD via the Iowa Mesonet, a loop of the last hour), fires
// (NIFC, tap one for its card) and smoke (NOAA HMS). Live data; kept after a reload.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
// A stand-in base map: the same kinds of layers as the real one (water, roads, place names) but no tiles
// to draw, so the test browser's software WebGL keeps up. The layer order is what's checked.
await ctx.route(/openfreemap\.org\/styles/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({
  version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { openmaptiles: { type: "vector", tiles: ["https://example.invalid/{z}/{x}/{y}.pbf"], maxzoom: 14 } },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#20201c" } },
    { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water", paint: { "fill-color": "#1d3b4c" } },
    { id: "highway_minor", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: { "line-color": "#555" } },
    { id: "place_city", type: "symbol", source: "openmaptiles", "source-layer": "place", layout: { "text-field": "{name}" } },
  ] }) }));
await ctx.route(/example\.invalid/, (r) => r.fulfill({ status: 404, body: "" }));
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
  return { water: vis("atlas-sat-water"), waterAt: ids.indexOf("atlas-sat-water"), sat: vis("atlas-sat"), hill: vis("atlas-hill"), satAt: ids.indexOf("atlas-sat"), hillAt: ids.indexOf("atlas-hill"), firstRoad, firstLabel, terrain: !!m.getTerrain(), pitch: Math.round(m.getPitch()) };
});
// ---- On top: weather radar, fires, smoke (live data).
const pk = page.getByRole("dialog", { name: "Map layers" });
if (!(await pk.count())) { await page.getByRole("button", { name: /^(Layers|Satellite|Terrain)$/ }).click(); await page.waitForTimeout(400); }
const tilesBefore = { ...tiles };
let radarHits = 0; ctx.on("requestfinished", (req) => { if (req.url().includes("mesonet.agron.iastate.edu")) radarHits++; });
// Zoomed in (software WebGL in the test browser falls over drawing the whole country): on a fire if there's one.
const near = await page.evaluate(async () => { const { hazardMap } = await import("/src/lib/hazards.ts"); const h = await hazardMap(); const f = h.fires.features.find((x) => x.properties.kind === "wild") ?? h.fires.features[0]; return f ? f.geometry.coordinates : [-105, 39.7]; });
await page.evaluate((c) => window.__atlasMap.jumpTo({ center: c, zoom: 11 }), near);
await pk.getByRole("switch", { name: "Weather radar" }).check(); await page.waitForTimeout(4000);
const radar = await page.evaluate(() => { const m = window.__atlasMap; return [0, 1, 2, 3, 4, 5].map((i) => (m.getLayer(`atlas-radar-${i}`) ? m.getPaintProperty(`atlas-radar-${i}`, "raster-opacity") : null)); });
check("radar: six frames, just now showing", radar.length === 6 && radar.every((o) => o !== null) && radar[5] > 0.5 && radar.slice(0, 5).every((o) => o === 0), radar);
check("…from the Iowa Mesonet (NOAA NEXRAD)", radarHits > 0, radarHits);
check("…a color key", (await pk.getByLabel("Light to heavy").count()) === 1);
const chipR = page.getByRole("button", { name: "Play the last hour of radar" });
check("a radar chip on the map: Radar · Now", (await chipR.count()) === 1 && /Radar · Now/.test(await chipR.innerText()));
await chipR.click(); await page.waitForTimeout(1600);
const playingLabel = await page.getByRole("button", { name: "Stop the radar loop" }).innerText().catch(() => "");
check("play: it steps back through the last hour", /min ago/.test(playingLabel), playingLabel);
await page.getByRole("button", { name: "Stop the radar loop" }).click(); await page.waitForTimeout(300);
await pk.getByRole("switch", { name: "Fires" }).check(); await page.waitForTimeout(8000);
const fireInfo = await page.evaluate(() => { const m = window.__atlasMap; const src = m.getSource("atlas-fires"); return { layer: !!m.getLayer("atlas-fire-dot"), n: src?._data?.features?.length ?? src?.serialize?.().data?.features?.length ?? null, areas: !!m.getLayer("atlas-fire-area") }; });
check("fires: dots for fires burning now, and their mapped edges", fireInfo.layer && fireInfo.areas && (fireInfo.n ?? 1) > 0, fireInfo);
await pk.getByRole("switch", { name: "Smoke" }).check(); await page.waitForTimeout(3000);
check("smoke: its own layer, under the place names", await page.evaluate(() => { const m = window.__atlasMap; const ids = m.getStyle().layers.map((l) => l.id); const firstName = m.getStyle().layers.findIndex((l) => l.type === "symbol" && l["source-layer"]); return ids.indexOf("atlas-smoke") >= 0 && ids.indexOf("atlas-smoke") < firstName; }));
check("credits for each", /Radar: NOAA/.test(await page.locator("body").innerText()) && /Fires: NIFC/.test(await page.locator("body").innerText()) && /Smoke: NOAA HMS/.test(await page.locator("body").innerText()));
await pk.getByRole("button", { name: "Close map layers" }).click(); await page.waitForTimeout(300);
await page.screenshot({ path: "tests/browser/.run/sc/map-ontop.png" });
// Tap a fire: its card.
const at = await page.evaluate(() => { const m = window.__atlasMap; const f = m.queryRenderedFeatures({ layers: ["atlas-fire-dot"] })[0]; if (!f) return null; m.jumpTo({ center: f.geometry.coordinates, zoom: 11 }); return f.properties.name; });
await page.waitForTimeout(2500);
if (at) {
  const box = await page.evaluate(() => { const m = window.__atlasMap; const c = m.getCanvas().getBoundingClientRect(); const p = m.project(m.getCenter()); return { x: c.x + p.x, y: c.y + p.y }; });
  await page.mouse.click(box.x, box.y); await page.waitForTimeout(1200);
  const pop = await page.locator(".atlas-fire-popup").innerText().catch(() => "");
  check("tap a fire: a card with its name and size", pop.length > 0 && /(acres|No details|contained|Started)/.test(pop), pop);
  await page.screenshot({ path: "tests/browser/.run/sc/map-fire.png" });
} else check("tap a fire: (none on screen to tap)", true);
await page.reload(); await page.waitForTimeout(7000);
// Fires and smoke come back once their data's in (a few seconds).
await page.waitForFunction(() => { const m = window.__atlasMap; return m?.getLayer("atlas-fire-dot") && m.getLayer("atlas-smoke"); }, null, { timeout: 25_000 }).catch(() => {});
const kept = await page.evaluate(() => { const m = window.__atlasMap; return { saved: localStorage.getItem("atlas-map-base"), layers: ["atlas-radar-5", "atlas-fire-dot", "atlas-smoke"].map((id) => `${id}:${m.getLayer(id) ? m.getLayoutProperty(id, "visibility") ?? "visible" : "none-layer"}`) }; });
check("kept after a reload: radar, fires and smoke on", kept.layers.every((l) => l.endsWith(":visible")), kept);
check("no page errors", !errs.length, errs);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
