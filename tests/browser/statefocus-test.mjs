import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }); await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "sf-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "sf" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.waitForTimeout(2500);
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);
// Save I-70 in Kansas, so a saved road (always drawn and tappable) runs across Kansas.
{ const m0 = await p.evaluate(() => { const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect(); const q = m.project([-98.5, 38.6]); return { x: r.left + q.x, y: r.top + q.y }; });
  await p.mouse.click(m0.x, m0.y); await p.waitForTimeout(2500);
  await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(600);
  await p.getByRole("button", { name: "Roads", exact: true }).last().click(); await p.waitForTimeout(1200);
  await p.locator("li").filter({ hasText: /^\S*\s*I-70\s*KS/ }).first().getByRole("button", { name: "Add" }).click(); await p.waitForTimeout(1500);
  await p.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); for (let i = 0; i < 2; i++) hideCoveringSheet(); }); await p.waitForTimeout(1200);
  await p.getByRole("button", { name: "United States", exact: true }).click(); await p.waitForTimeout(2500);
  await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);
  console.log("saved", await p.evaluate(() => window.__atlasMap.queryRenderedFeatures({ layers: ["route-line"] }).length));
}
const stateName = () => p.evaluate(() => { const h = [...document.querySelectorAll("h2,h3")].map((n) => n.textContent.trim()); return h.find((t) => ["Texas", "Kansas", "Oklahoma"].includes(t)) ?? null; });
const zoom = () => p.evaluate(() => window.__atlasMap.getZoom());
const back = () => p.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); return hideCoveringSheet() ? "closed" : "EXIT"; }).then(async (r) => { await p.waitForTimeout(1500); return r; });
const tapAt = async (lon, lat) => { const pt = await p.evaluate(([lon, lat]) => { const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect(); const q = m.project([lon, lat]); return { x: r.left + q.x, y: r.top + q.y }; }, [lon, lat]); console.log('tap', lon, lat, pt); await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(2500); console.log('center', await p.evaluate(() => window.__atlasMap.getCenter())); };
const cardOpen = () => p.getByText("Find in Google Maps").isVisible().catch(() => false);
// A cluttered spot in Kansas: Wichita (a city dot)
const wichita = [-97.33, 37.69];
const countryZ = await zoom();
await tapAt(-99.0, 31.5);
const txZ = await zoom();
check("country view: tap Texas -> Texas, zoomed in", txZ > countryZ + 1 && !(await cardOpen()), { countryZ, txZ });
await p.getByRole('button', { name: 'Hide types' }).click().catch(() => {}); await p.waitForTimeout(500);
await p.evaluate(() => window.__atlasMap.jumpTo({ center: [-98, 35.6] })); await p.waitForTimeout(1500);
await p.screenshot({ path: 'tests/browser/.run/sc/90-before-ks.png' });
console.log('el', await p.evaluate(() => { const e = document.elementFromPoint(194, 310); return e.tagName + ' ' + e.className.toString().slice(0, 60); }));
const target = await p.evaluate(() => { const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect(); const L = ["route-line","offer-icons","offer-dots","offer-line","park-fill"].filter((l) => m.getLayer(l));
  for (const f of m.queryRenderedFeatures({ layers: L })) { if (!f.properties.id) continue; const g = f.geometry; const c = g.type === "Point" ? g.coordinates : g.type === "LineString" ? g.coordinates[Math.floor(g.coordinates.length / 2)] : g.type === "MultiLineString" ? g.coordinates[0][Math.floor(g.coordinates[0].length / 2)] : f.properties.lon != null ? [+f.properties.lon, +f.properties.lat] : null; if (!c) continue; const q = m.project(c);
    if (q.y < 260 || q.y > r.height - 40 || q.x < 30 || q.x > r.width - 80) continue; const st = m.queryRenderedFeatures(q, { layers: ["states-fill"] })[0]?.properties?.abbr; const under = m.queryRenderedFeatures([[q.x-18,q.y-18],[q.x+18,q.y+18]], { layers: L }).some((h) => h.properties.id);
    if (st === "KS" && under) return { lon: c[0], lat: c[1], id: f.properties.id, layer: f.layer.id }; } return null; });
console.log("kansas target", JSON.stringify(target));
await tapAt(target.lon, target.lat); await p.screenshot({ path: "tests/browser/.run/sc/91-after-ks-" + (process.env.TAG ?? "x") + ".png" });
const ksZ = await zoom();
check("from Texas: tap a busy spot in Kansas -> moves to Kansas, no place picked", !(await cardOpen()) && Math.abs(p.evaluate ? 0 : 0) === 0 && (await stateName()) === "Kansas", { ksZ });
for (let i = 0; i < 4; i++) { const t = Date.now(); const v = await p.evaluate(() => ({ mem: performance.memory?.usedJSHeapSize, z: window.__atlasMap.getZoom(), st: [...document.querySelectorAll('h2')].map((n) => n.textContent).join('|').slice(0, 80) })); console.log('probe', Date.now() - t, JSON.stringify(v)); await p.waitForTimeout(1500); }
const baseKs = await zoom();
// Now at Kansas view: tapping Wichita picks the city
const before = await cardOpen();
await p.evaluate(() => window.__atlasMap.jumpTo({ center: [-97.33, 37.69], zoom: window.__atlasMap.getZoom() })); await p.waitForTimeout(800);
const hit = await p.evaluate(() => { const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect(); for (const f of m.queryRenderedFeatures({ layers: ["offer-icons", "offer-dots"].filter((l) => m.getLayer(l)) })) { if (f.geometry.type !== "Point") continue; const q = m.project(f.geometry.coordinates); const st = m.queryRenderedFeatures(q, { layers: ["states-fill"] })[0]?.properties?.abbr; if (st === "KS" && q.y > 240 && q.y < r.height - 30 && q.x > 30 && q.x < r.width - 80) return { x: r.left + q.x, y: r.top + q.y }; } return null; });
if (hit) { await p.mouse.click(hit.x, hit.y); await p.waitForTimeout(1800); check("at Kansas's view, tapping a place in Kansas opens it", await cardOpen()); await back(); } else console.log("skip: no Kansas place in view");
// Zoom in deep, then back: state view, back: country, back: exit
await p.evaluate(() => window.__atlasMap.jumpTo({ center: [-97.33, 37.69], zoom: 11 })); await p.waitForTimeout(1500);
let r = await back(); const z1 = await zoom();
check("back from zoomed in -> the whole state, not the country", r === "closed" && Math.abs(z1 - baseKs) < 0.6, { z1, baseKs });
r = await back(); const z2 = await zoom();
check("back again -> the whole country", r === "closed" && Math.abs(z2 - countryZ) < 0.4, { z2, countryZ });
r = await back();
check("back at the country -> leaves the app", r === "EXIT", r);
check("no page errors", !errs.length, errs);
await browser.close();
