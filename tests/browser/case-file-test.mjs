import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { county: "Oneida County" } }) }));
await ctx.route(/_serverFn\//, (route) => {
  const u = route.request().url();
  const fn = Buffer.from((u.split("/_serverFn/")[1] || "").split("?")[0], "base64").toString();
  if (!/mySpecimens/.test(fn) || !u.includes("?")) return route.continue();
  const [base] = u.split("?");
  const payload = '{"t":{"t":10,"i":0,"p":{"k":["data","context"],"v":[{"t":10,"i":1,"p":{"k":["lab"],"v":[{"t":2,"s":2}]},"o":0},{"t":11,"i":2,"p":{"k":["bearerToken"],"v":[{"t":2,"s":1}]},"o":0}]},"o":0},"f":127,"m":[]}';
  return route.continue({ url: base + "?payload=" + encodeURIComponent(payload) });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Detective" }) }), `cf-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const { filePhoto } = await import("/src/lib/bounty.ts");
  const c = document.createElement("canvas"); c.width = 300; c.height = 400; c.getContext("2d").fillRect(0, 0, 300, 400);
  const sp = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat, lon, county: "Oneida" } });
  await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg"), clear: true, odds: 20, at: Date.now() });
  await filePhoto({ data: { id: sp.id, clear: true } });
}, [HOME.lat, HOME.lon]);
let e = await call("/src/lib/bounty.ts", "closeCase", { kind: "bigfoot", lab: true });
check("no jar: won't close", /specimen jar/.test(e.err ?? ""), e);
const jar = await call("/src/lib/hunt.ts", "labSpecimen", { kind: "bigfoot" });
check("lab jar", !jar.err, jar);
// Evidence on the phone: tracks + a trail cam sighting
await page.evaluate(async () => {
  (await import("/src/lib/case-files.ts")).logTracks("bigfoot");
  const { kvStore } = await import("/src/lib/idb-kv.ts");
  const at = Date.now() - 3600000;
  await kvStore("trail-cams").put("state", { builds: [], ready: 0, storeDays: {}, nextN: 2, cams: [{ id: "c1", n: 1, lat: 0, lon: 0, at: at - 1000, photo: "", near: "", sightings: [{ at, kind: "bigfoot", spot: "" }] }] });
});
// UI: guide page shows 5 of 5 and closes
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.getByRole("button", { name: "Field guide" }).click(); await page.waitForTimeout(800);
await page.locator(`[role="dialog"][aria-label="Field guide"] li button[aria-label^="Bigfoot"]`).first().click(); await page.waitForTimeout(2500);
let t = await page.evaluate(() => document.body.innerText);
check("case file: 5 of 5", /Case file · 5 of 5/i.test(t), t.match(/Case file[^\n]*/i)?.[0]);
await page.getByRole("button", { name: "Close the case" }).click(); await page.waitForTimeout(1500);
t = await page.evaluate(() => document.body.innerText);
check("closed: full file + plaque", /CASE CLOSED/.test(t) && /The full file/.test(t), t.slice(0, 200));
await page.getByText(/The full file/).scrollIntoViewIfNeeded();
await page.screenshot({ path: "tests/browser/.run/sc/casefile.png" });
const cc = (await call("/src/lib/bounty.ts", "closedCases", {})).ok;
check("plaque on file", cc.some((c) => c.kind === "bigfoot"), cc);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
