// A spot you can't walk to: within 500 ft, binoculars catch it from where you stand (and cost a pair).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 400))); if (!ok) fails++; };
const HOME = { lat: 44.5236, lon: -88.0133 };
const ftN = (f) => f / 364000;
const ftE = (f) => f / 364000 / Math.cos((HOME.lat * Math.PI) / 180);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 5 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Docker" }) }), `dk-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e.message ?? e) }; } }, [mod, fn, data]);

// Spots on a ring 300 ft out (the end of the dock), and a ring 1,000 ft out (past the binoculars' 800); nothing close.
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const spots = [];
for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; spots.push([`osm:n${310000 + i}`, i % 2 ? "water" : "park", `Dock ${i}`, +(HOME.lat + ftN(300 * Math.cos(a))).toFixed(6), +(HOME.lon + ftE(300 * Math.sin(a))).toFixed(6)]); }
for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; spots.push([`osm:n${320000 + i}`, i % 2 ? "water" : "park", `Far ${i}`, +(HOME.lat + ftN(1000 * Math.cos(a))).toFixed(6), +(HOME.lon + ftE(1000 * Math.sin(a))).toFixed(6)]); }
check("seed spots", !(await call("/src/lib/hunt.ts", "devHuntSpots", { tile, spots })).err);
const sp = await page.evaluate(async ([spots]) => {
  const c = await import("/src/lib/cryptids.ts"); const s = await import("/src/lib/hunt-states.ts"); const g = await import("/src/lib/hunt-supplies.ts");
  return c.spawnsFor(spots, c.windowOf(Date.now()), s.huntStateOf, Date.now()).filter((x) => x.creature.tier !== "legendary").map((x) => ({ spot: x.spot[0], name: x.spot[2], kind: x.creature.id, gear: g.gearFor(x.creature) }));
}, [spots]);
const near = sp.filter((x) => x.name.startsWith("Dock"));
const far = sp.find((x) => x.name.startsWith("Far"));
check("something spawned on the dock ring", near.length > 0, sp);
const target = near[0];
await call("/src/lib/bounty.ts", "devCash", { cash: 5000 });
for (const g of target.gear.filter((k) => k !== "binoculars")) await call("/src/lib/bounty.ts", "buyItem", { item: `gear:${g}` });
const at = { lat: HOME.lat, lon: HOME.lon, accuracy: 5, county: "Brown" };
const close = await call("/src/lib/hunt.ts", "catchCryptid", { ...at, spot: target.spot, tile });
check("on foot: too far (300 ft)", /Get closer/.test(close.err ?? ""), close);
const noBino = await call("/src/lib/hunt.ts", "catchCryptid", { ...at, spot: target.spot, tile, far: true });
check("from afar without binoculars: refused", /binoculars/i.test(noBino.err ?? ""), noBino);
if (far) {
  const tooFar = await call("/src/lib/hunt.ts", "catchCryptid", { ...at, spot: far.spot, tile, far: true });
  check("past 800 ft: too far even for binoculars", /Too far even for binoculars/.test(tooFar.err ?? ""), tooFar);
}

// The UI: the "Can't get there?" row (before buying, it says binoculars are needed).
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
const row = page.getByLabel("Spot it from here");
check("the hunt offers to spot it from here", (await row.count()) === 1 && /Can't get there\?/.test(await row.innerText()), await page.locator("body").innerText().then((t) => t.slice(-600)));
check("without binoculars it says so", /Needs .*binoculars/i.test(await row.innerText()), await row.innerText());
await page.screenshot({ path: "tests/browser/.run/sc/far-spot.png" });

// Buy binoculars: "Use binoculars" opens the camera as binoculars, held sideways.
await call("/src/lib/bounty.ts", "buyItem", { item: "gear:binoculars" });
await page.evaluate(async () => (await import("/src/lib/hunt-bag.ts").catch(() => null))?.loadBag?.());
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click().catch(() => {}); await page.waitForTimeout(400);
await page.reload(); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.getByLabel("Spot it from here").getByRole("button", { name: "Use binoculars" }).click(); await page.waitForTimeout(1500);
const cam = page.getByRole("dialog", { name: "Cryptid camera" });
check("binoculars: asks you to turn the phone sideways", (await cam.getByText("Turn your phone sideways").count()) === 1 && (await cam.getByRole("button", { name: "Take the shot" }).isDisabled()));
await page.screenshot({ path: "tests/browser/.run/sc/bino-portrait.png" });
await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(1200);
check("sideways: looking through the binoculars", (await cam.getByText("Turn your phone sideways").count()) === 0 && /Binoculars · 3×/.test(await cam.innerText()));
await page.screenshot({ path: "tests/browser/.run/sc/bino-landscape.png" });
await cam.getByRole("button", { name: "Put the camera away" }).click(); await page.waitForTimeout(500);
await page.setViewportSize({ width: 390, height: 844 });
const before = (await call("/src/lib/hunt.ts", "huntBag")).ok?.gear?.binoculars ?? null;
const got = await call("/src/lib/hunt.ts", "catchCryptid", { ...at, spot: target.spot, tile, far: true, saw: target.kind });
check("from afar with binoculars: caught", got.ok?.kind === target.kind, got);
const after = (await call("/src/lib/hunt.ts", "huntBag")).ok?.gear?.binoculars ?? 0;
if (before != null) check("used a pair of binoculars", (after ?? 0) === before - 1, { before, after });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
