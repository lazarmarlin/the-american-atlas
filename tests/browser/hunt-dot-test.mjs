// While hunting, the map's "you" dot follows every location fix right away (not the tracker's slow ones), and a compass shows.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 400))); if (!ok) fails++; };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Walker" }) }), `wk-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
const dot = () => page.evaluate(() => { const m = window.__atlasMap; const s = m?.getSource("you"); const d = s?.serialize?.().data ?? s?._data; const f = d?.features?.[0]; return f ? { at: f.geometry.coordinates, h: f.properties.h ?? null } : null; });
const first = await dot();
check("hunting: your dot is on the map", first && Math.abs(first.at[1] - HOME.lat) < 0.001, first);

// Walk north 10 m a second for five steps: the dot keeps up with each one.
const lags = [];
for (let i = 1; i <= 5; i++) {
  const lat = HOME.lat + i * 0.00009;
  await ctx.setGeolocation({ latitude: lat, longitude: HOME.lon, accuracy: 6 });
  const t0 = Date.now();
  let ok = false;
  while (Date.now() - t0 < 4000) {
    const d = await dot();
    if (d && Math.abs(d.at[1] - lat) < 0.00002) { ok = true; break; }
    await page.waitForTimeout(100);
  }
  lags.push(ok ? Date.now() - t0 : null);
}
check("each step shows on the map within 2 seconds", lags.every((l) => l != null && l < 2000), lags);
console.log("   lags (ms):", lags.join(", "));

// Compass.
const compass = page.getByRole("button", { name: /^Compass/ });
check("a compass on the hunt map", (await compass.count()) === 1);
// The phone's compass: an absolute orientation event.
await page.evaluate(() => { const e = new Event("deviceorientationabsolute"); Object.assign(e, { alpha: 270, beta: 0, gamma: 0, absolute: true }); for (let i = 0; i < 30; i++) window.dispatchEvent(e); });
await page.waitForTimeout(600);
check("facing east (from the phone's compass)", /facing E, 9\d degrees/.test((await compass.getAttribute("aria-label")) ?? ""), await compass.getAttribute("aria-label"));
// Held up sideways (the way you'd look through binoculars), facing north: alpha alone said west.
await page.evaluate(() => { const e = new Event("deviceorientationabsolute"); Object.assign(e, { alpha: 90, beta: 0, gamma: -90, absolute: true }); for (let i = 0; i < 40; i++) window.dispatchEvent(e); });
await page.waitForTimeout(600);
check("held up sideways facing north: says north", /facing N, (35\d|[0-9]|1[0-5]) degrees/.test((await compass.getAttribute("aria-label")) ?? ""), await compass.getAttribute("aria-label"));
// Back to east, held up like a phone you're looking at (tilted 60°).
await page.evaluate(() => { const e = new Event("deviceorientationabsolute"); Object.assign(e, { alpha: 270, beta: 60, gamma: 0, absolute: true }); for (let i = 0; i < 40; i++) window.dispatchEvent(e); });
await page.waitForTimeout(600);
const beam = await dot();
check("the beam on your marker points the same way", beam?.h != null && Math.abs(beam.h - 90) < 10, beam);
// Turn the map; tap the compass for north up.
await page.evaluate(() => window.__atlasMap.setBearing(60)); await page.waitForTimeout(300);
const turned = await page.evaluate(() => ({ b: window.__atlasMap.getBearing(), dial: document.querySelector('[aria-label^="Compass"] span span')?.getAttribute("style") }));
check("the dial turns with the map", Math.abs(turned.b - 60) < 1 && /rotate\(-60deg\)/.test(turned.dial ?? ""), turned);
await page.screenshot({ path: "tests/browser/.run/sc/hunt-compass.png" });
await compass.click(); await page.waitForTimeout(800);
check("tap: north back up", Math.abs(await page.evaluate(() => window.__atlasMap.getBearing())) < 1);
await page.screenshot({ path: "tests/browser/.run/sc/hunt-compass.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
