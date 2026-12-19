import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
let WEATHER = 0; // current weather_code
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => {
  const u = new URL(r.request().url());
  if (u.searchParams.get("current")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ current: { weather_code: WEATHER } }), headers: { "access-control-allow-origin": "*" } });
  if (u.searchParams.get("hourly")?.includes("precipitation")) {
    const start = Math.floor((Date.now() - 3 * 86400000) / 3600000) * 3600000;
    const time = [], code = [], pr = [];
    for (let t = start; t < Date.now() + 3600000; t += 3600000) { time.push(new Date(t).toISOString().slice(0, 13) + ":00"); code.push(95); pr.push(5); }
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ hourly: { time, weather_code: code, precipitation: pr } }), headers: { "access-control-allow-origin": "*" } });
  }
  return r.fulfill({ contentType: "application/json", body: "[]", headers: { "access-control-allow-origin": "*" } });
});
await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { city: "Rhinelander" } }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Unlucky" }) }), `ml-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const B = "/src/lib/bounty.ts";
const call = (fn, data) => page.evaluate(async ([B, fn, data]) => { try { const m = await import(B); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [B, fn, data]);
// Money: sell a clear legendary photo to the paper
await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { sellPhoto, filePhoto } = await import("/src/lib/bounty.ts");
  for (const kind of ["bigfoot", "mothman"]) {
    const sp = await catchCryptid({ data: { lab: true, kind, lat, lon, county: "Oneida" } });
    await filePhoto({ data: { id: sp.id, clear: true } });
    await sellPhoto({ data: { id: sp.id, clear: true, state: "WI", to: kind === "bigfoot" ? "paper" : "bureau", paper: "Rambler" } });
  }
}, [HOME.lat, HOME.lon]);
let w = (await call("myWallet")).ok;
check("has cash and prices", w.cash > 100 && w.prices["kit:tripod"] > 0 && w.prices["gear:binoculars"] > 0 && w.kit.length === 0, w);
w = (await call("buyItem", { item: "kit:tripod" })).ok;
check("bought a tripod", w?.kit.includes("tripod"), w);
let e = await call("buyItem", { item: "kit:tripod" });
check("one tripod only", /already have/.test(e.err ?? ""), e);
w = (await call("buyItem", { item: "gear:binoculars" })).ok;
check("bought binoculars", w?.gear.binoculars === 1, w);
e = await call("buyItem", { item: "kit:jetpack" });
check("unknown item refused", /don't sell/.test(e.err ?? ""), e);
// Bad luck (forced): something breaks
const r1 = await page.evaluate(async ([lat, lon]) => { const { fieldMishap } = await import("/src/lib/hunt-mishaps.ts"); localStorage.removeItem("hunt-mishap-last"); return fieldMishap({ lat, lon, spotKind: "water" }, () => 0); }, [HOME.lat, HOME.lon]);
w = (await call("myWallet")).ok;
check("mishap: something broke, and it's gone from the bag", typeof r1 === "string" && (!w.kit.includes("tripod") || !w.gear.binoculars), [r1, w.kit, w.gear]);
console.log("   ", r1);
const r2 = await page.evaluate(async ([lat, lon]) => { const { fieldMishap } = await import("/src/lib/hunt-mishaps.ts"); return fieldMishap({ lat, lon, spotKind: "water" }, () => 0); }, [HOME.lat, HOME.lon]);
check("at most one an hour", r2 === null, r2);
// Rain cover in the snow
WEATHER = 73;
await call("buyItem", { item: "kit:rain-cover" });
await call("buyItem", { item: "gear:thermal" });
const r3 = await page.evaluate(async ([lat, lon]) => { const { fieldMishap } = await import("/src/lib/hunt-mishaps.ts"); localStorage.removeItem("hunt-mishap-last"); return fieldMishap({ lat: lat + 1, lon, spotKind: "woods" }, () => 0); }, [HOME.lat, HOME.lon]);
check("rain cover keeps it dry in the snow", /rain cover kept/.test(r3 ?? ""), r3);
WEATHER = 0;
const r4 = await page.evaluate(async ([lat, lon]) => { const { fieldMishap } = await import("/src/lib/hunt-mishaps.ts"); localStorage.removeItem("hunt-mishap-last"); return fieldMishap({ lat: lat - 1, lon, spotKind: "woods" }, () => 0.5); }, [HOME.lat, HOME.lon]);
check("fair weather, ordinary luck: nothing", r4 === null, r4);
// Trail cam in a three-day thunderstorm
const cams = await page.evaluate(async ([lat, lon]) => {
  const { kvStore } = await import("/src/lib/idb-kv.ts");
  const at = Date.now() - 60 * 3600000;
  await kvStore("trail-cams").put("state", { builds: [], ready: 0, storeDays: {}, nextN: 2, cams: [{ id: "cam-test-1", n: 1, lat, lon, at, photo: "", near: "Boom Lake", sightings: [{ at: at + 3600000, kind: "bigfoot", spot: "" }, { at: Date.now() + 3600000, kind: "bigfoot", spot: "" }] }] });
  const { checkCamsWeather } = await import("/src/lib/hunt-mishaps.ts");
  const lines = await checkCamsWeather();
  const { loadCams } = await import("/src/lib/trail-cams.ts");
  return { lines, cam: (await loadCams()).cams[0] };
}, [HOME.lat, HOME.lon]);
check("storm: the cam got wrecked", cams.cam.broken && cams.lines.length === 1, cams);
console.log("   ", cams.lines[0]);
check("no sightings after it broke", cams.cam.sightings.every((s) => s.at <= cams.cam.broken.at), cams.cam);
// UI: money tab outfitters + bad luck
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1200);
await page.evaluate(async ([v, s]) => (await import("/src/components/hunt-money.tsx")).openMoney(v, s ?? undefined), ["shops", "insurance"]); await page.waitForTimeout(1500);
let mt = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "");
await page.evaluate(async ([v, s]) => (await import("/src/components/hunt-money.tsx")).openMoney(v, s ?? undefined), ["shops", "gear"]); await page.waitForTimeout(1500);
mt += await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "");
check("outfitters + bad luck shown", /Outfitters/i.test(mt) && /Telephoto/.test(mt) && /Bad luck/i.test(mt), mt.slice(0, 400));
await page.evaluate(() => [...document.querySelectorAll('[role="dialog"][aria-label="Basecamp"] p')].find((p) => /Outfitters/i.test(p.textContent))?.scrollIntoView());
await page.screenshot({ path: "tests/browser/.run/sc/outfitters.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
