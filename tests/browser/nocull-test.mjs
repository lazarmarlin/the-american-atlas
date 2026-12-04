import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4000);
// The real map, with Texas's catalog.
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "cull-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "cull" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);
const tapAt = async (lon, lat) => { const pt = await p.evaluate(([lon, lat]) => { const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect(); const q = m.project([lon, lat]); return { x: r.left + q.x, y: r.top + q.y }; }, [lon, lat]); await p.mouse.click(pt.x, pt.y); };
await p.waitForFunction(() => window.__atlasMap?.loaded(), null, { timeout: 30000 });
for (let i = 0; i < 4; i++) {
  await tapAt(-99.0, 31.5); await p.waitForTimeout(6000);
  if (await p.evaluate(() => window.__atlasMap.getSource("offer-places").serialize().data.features.length)) break;
}
await p.screenshot({ path: "tests/browser/.run/games/cull-state.png" });
const count = (id) => p.evaluate((id) => window.__atlasMap.getSource(id).serialize().data.features.length, id);
const near = (id, lon, lat, d) => p.evaluate(([id, lon, lat, d]) => window.__atlasMap.getSource(id).serialize().data.features.filter((f) => f.geometry.type === "Point" && Math.abs(f.geometry.coordinates[0] - lon) < d && Math.abs(f.geometry.coordinates[1] - lat) < d).length, [id, lon, lat, d]);
const whole = await count("offer-places"), wholeRoads = await count("offers");
console.log("Texas catalog on the map at the state view:", whole, "places,", wholeRoads, "roads");
check("state catalog loaded", whole > 500, whole);
const sends = await p.evaluate(async () => {
  const m = window.__atlasMap; let n = 0;
  for (const id of ["offer-places", "offers", "places", "routes", "towns"]) { const src = m.getSource(id); if (!src) continue; const real = src.setData.bind(src); src.setData = (d) => { n++; return real(d); }; }
  for (const c of [[-97.74, 30.27], [-95.37, 29.76], [-98.49, 29.42], [-96.8, 32.78]]) { m.jumpTo({ center: c, zoom: 9 }); await new Promise((r) => setTimeout(r, 900)); }
  return n;
});
check("panning around the state: nothing re-sent to the map (no stutter source)", sends === 0, sends);
check("Houston's places there without waiting (whole set)", (await near("offer-places", -95.37, 29.76, 0.1)) > 0);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
