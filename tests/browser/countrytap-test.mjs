import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }); await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "tap-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "tap" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4000);
await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.waitForTimeout(5000);
await p.evaluate(() => window.__atlasMap.jumpTo({ center: [-95, 38.5], zoom: window.__atlasMap.getZoom() + 0.9 })); await p.waitForTimeout(2500);
console.log(await p.evaluate(() => { const m = window.__atlasMap; return { z: m.getZoom(), n: ["offer-icons","offer-dots","offer-line","route-line","park-fill","states-fill"].map((l) => l + ":" + m.queryRenderedFeatures({ layers: [l] }).length).join(" ") }; }));
// Find a rendered feature (city dot/route) over Kansas/Missouri area at country zoom
const hit = await p.evaluate(() => {
  const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect();
  const layers = ["offer-icons", "offer-dots", "offer-line", "route-line", "place-dots", "place-icons"].filter((l) => m.getLayer(l));
  const fs = m.queryRenderedFeatures({ layers });
  for (const f of fs) { if (f.geometry.type !== "Point") continue; const q = m.project(f.geometry.coordinates); const st = m.queryRenderedFeatures(q, { layers: ["states-fill"] })[0]?.properties?.abbr; if (st && q.y > 220 && q.y < r.height - 40 && q.x > 20 && q.x < r.width - 70) return { x: r.left + q.x, y: r.top + q.y, st, id: f.properties.id, zoom: m.getZoom() }; }
  for (const f of m.queryRenderedFeatures({ layers: ["park-fill"] })) { if (!f.properties.id) continue; const q0 = m.project([+f.properties.lon, +f.properties.lat]); const ok = m.queryRenderedFeatures(q0, { layers: ["park-fill"] }).some((g) => g.properties.id === f.properties.id); const st = m.queryRenderedFeatures(q0, { layers: ["states-fill"] })[0]?.properties?.abbr; if (ok && st && q0.y < r.height - 40) return { x: r.left + q0.x, y: r.top + q0.y, st, id: f.properties.id, zoom: m.getZoom() }; }
  for (const f of fs) { const c = f.geometry.type === "Point" ? f.geometry.coordinates : f.geometry.type === "LineString" ? f.geometry.coordinates[Math.floor(f.geometry.coordinates.length / 2)] : null; if (!c) continue; const q = m.project(c); const st = m.queryRenderedFeatures(q, { layers: ["states-fill"] })[0]?.properties?.abbr; if (st) return { x: r.left + q.x, y: r.top + q.y, st, id: f.properties.id, zoom: m.getZoom() }; }
  return null;
});
console.log(hit); check("found something on top of a state at country zoom", !!hit, hit);
const state0 = await p.evaluate(() => document.body.innerText.includes("Pick a category"));
await p.mouse.click(hit.x, hit.y); await p.waitForTimeout(2500);
const after = await p.evaluate(() => ({ zoom: window.__atlasMap.getZoom(), text: document.body.innerText }));
check("country zoom: tap opens the state and zooms in, no place card", after.zoom > hit.zoom + 1 && after.text.includes("Pick a category") && !after.text.includes("Find in Google Maps"), { z: after.zoom, hz: hit.zoom });
// Zoomed in now: tapping a place picks it
const hit2 = await p.evaluate(() => {
  const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect();
  const fs = m.queryRenderedFeatures({ layers: ["offer-icons", "offer-dots"].filter((l) => m.getLayer(l)) });
  const f = fs.find((f) => f.geometry.type === "Point"); if (!f) return null; const q = m.project(f.geometry.coordinates);
  if (q.y < 230 || q.y > r.height - 20 || q.x < 20 || q.x > r.width - 70) return null;
  return { x: r.left + q.x, y: r.top + q.y };
});
if (hit2) { await p.mouse.click(hit2.x, hit2.y); await p.waitForTimeout(1800); check("zoomed in: tapping a place opens its card", await p.getByText("Find in Google Maps").count() > 0); } else console.log("skip: no place in view to tap");
check("no page errors", !errs.length, errs);
await browser.close();
