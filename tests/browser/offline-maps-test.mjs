import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: "block" });
// A stand-in for the tile server: a style, its tile list, fonts, and (empty) vector tiles.
let online = true; const tileHits = []; let styleHits = 0;
const STYLE = { version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: { openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" } }, layers: [{ id: "bg", type: "background", paint: { "background-color": "#111" } }, { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water", paint: { "fill-color": "#123" } }] };
await ctx.route(/openfreemap\.org/, async (route) => {
  const url = route.request().url();
  if (!online) { const m0 = url.match(/\/(\d+)\/(\d+)\/(\d+)\.pbf$/); if (m0) tileHits.push(`${m0[1]}/${m0[2]}/${m0[3]}`); return route.abort("internetdisconnected"); }
  if (url.endsWith("/styles/dark")) { styleHits++; return route.fulfill({ contentType: "application/json", body: JSON.stringify(STYLE) }); }
  if (url.endsWith("/planet")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ tiles: ["https://tiles.openfreemap.org/planet/20251101_001001_pt/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14 }) });
  const m = url.match(/\/(\d+)\/(\d+)\/(\d+)\.pbf$/); if (m) { tileHits.push(`${m[1]}/${m[2]}/${m[3]}`); return route.fulfill({ contentType: "application/x-protobuf", body: Buffer.alloc(0) }); }
  return route.fulfill({ status: 404, body: "" });
});
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "om-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "om" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(5000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
const src = await p.evaluate(() => window.__atlasMap.getStyle().sources.openmaptiles);
check("the map's tiles load through the saved-first loader", src?.tiles?.[0]?.startsWith("atlas://tiles.openfreemap.org/planet/"), src);
await p.goto("http://127.0.0.1:8080/?settings=atlas"); await p.waitForTimeout(3500);
await p.getByRole("button", { name: /^State to save:/ }).click(); await p.getByRole("searchbox").or(p.getByLabel("Search State to save")).fill("rhode"); await p.getByRole("option", { name: /^Rhode Island/ }).click(); await p.getByRole("button", { name: "Save map" }).click();
await p.waitForFunction(() => /Rhode Island/.test(document.body.innerText) && /saved \d/.test(document.body.innerText) && !/Saving/.test(document.body.innerText), null, { timeout: 120000 });
const saved = await p.evaluate(async () => { const { useOfflineMaps } = await import("/src/lib/offline-maps.ts"); await useOfflineMaps.getState().load(); return useOfflineMaps.getState().regions; });
check("Rhode Island saved, deep enough for streets", saved.length === 1 && saved[0].abbr === "RI" && saved[0].zoom >= 11 && saved[0].tiles > 50, saved.map((r) => ({ ...r, keys: r.keys?.length })));
await p.screenshot({ path: "tests/browser/.run/sc/d1-offline-settings.png" });
const keys = new Set(saved[0].keys);
// No signal: the app opens with the saved style and draws Rhode Island from saved tiles.
online = false; tileHits.length = 0;
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(6000);
await p.evaluate(() => window.__atlasMap.jumpTo({ center: [-71.5, 41.7], zoom: 10 })); await p.waitForTimeout(4000);
const off = await p.evaluate(() => { const m = window.__atlasMap; return { src: m.getStyle().sources.openmaptiles?.tiles?.[0], loaded: m.isSourceLoaded("openmaptiles") }; });
check("offline: the style still comes up (saved copy)", off.src?.startsWith("atlas://"), off);
const needed = await p.evaluate(() => { const m = window.__atlasMap; const z = Math.floor(m.getZoom()); const b = m.getBounds(); const n = 2 ** z; const x = (lon) => Math.floor(((lon + 180) / 360) * n); const y = (lat) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n); }; const out = []; for (let i = x(b.getWest()); i <= x(b.getEast()); i++) for (let j = y(b.getNorth()); j <= y(b.getSouth()); j++) out.push(`${z}/${i}/${j}`); return out; });
const inState = needed.filter((k) => keys.has(k));
const wentToNetwork = tileHits.filter((k) => keys.has(k));
console.log("view tiles", needed.length, "saved among them", inState.length, "saved ones that still hit the network", wentToNetwork.length);
check("offline: Rhode Island's tiles all load from the phone", off.loaded && inState.length > 0 && wentToNetwork.length === 0, { off, wentToNetwork });
// Delete frees it
online = true;
await p.goto("http://127.0.0.1:8080/?settings=atlas"); await p.waitForTimeout(3000);
await p.getByRole("button", { name: "Delete" }).click(); await p.waitForTimeout(1500);
const left = await p.evaluate(async () => { const { useOfflineMaps } = await import("/src/lib/offline-maps.ts"); return useOfflineMaps.getState().regions.length; });
check("delete removes the saved state", left === 0, left);
check("no page errors", !errs.length, errs);
await browser.close();
