// Hunting with no signal (field-log.ts): a catch and a pickup with the server unreachable are kept on
// the phone and shown straight away; once there's signal they sync, checked as of when they happened.
// One the server turns down comes back out, with why; one older than 3 days doesn't count.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const ft = (feet, north = true) => feet / 364000 * (north ? 1 : 1 / Math.cos(HOME.lat * Math.PI / 180));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation", "camera"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { city: "Rhinelander" } }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
page.on("console", (m) => /field-log/.test(m.text()) && console.log("CONSOLE", m.text().slice(0, 300)));
await page.addInitScript(() => localStorage.setItem("hunt-walkthrough", "done"));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "offline" }) }), `off-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const spots = []; for (let i = 0; i < 60; i++) spots.push([`osm:n${200000 + i}`, ["woods", "park", "water", "high"][i % 4], `Spot ${i}`, +(HOME.lat + ft(300 + (i % 6) * 300)).toFixed(5), +(HOME.lon + ft((i % 10) * 400 - 2000, false)).toFixed(5)]);
const FLOUR = ["osm:n300010", "flour", "Mill Diner", +(HOME.lat - ft(400)).toFixed(5), HOME.lon];
await page.evaluate(async ([tile, spots, supplies]) => (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots, supplies } }), [tile, spots, [FLOUR]]);
// A spot with something on it that takes no gear (none in a new bag).
const target = await page.evaluate(async ([spots]) => {
  const c = await import("/src/lib/cryptids.ts"); const st = await import("/src/lib/hunt-states.ts"); const sup = await import("/src/lib/hunt-supplies.ts");
  const s = c.spawnsFor(spots, c.windowOf(Date.now()), st.huntStateOf, undefined, false, 1).find((x) => !sup.gearFor(x.creature).length && !x.creature.sacred);
  return s ? { id: s.spot[0], lat: s.spot[3], lon: s.spot[4], kind: s.creature.id, name: s.creature.name } : null;
}, [spots]);
check("a spot with a no-gear creature this window", Boolean(target), target);
// Online once: the hunt keeps the area, the bag, the wallet and your catches on the phone.
const huntBtn = () => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Cryptid Hunt");
await page.waitForFunction(`(${huntBtn})()`, null, { timeout: 30000 });
await page.evaluate(`(${huntBtn})().click()`); await page.waitForTimeout(7000);
// No signal: the server can't be reached.
await ctx.route(/\/_serverFn\//, (r) => r.abort("internetdisconnected"));
await ctx.setGeolocation({ latitude: target.lat, longitude: target.lon, accuracy: 5 }); await page.waitForTimeout(4000);
check("the catch button shows", (await page.getByRole("button", { name: "Catch it" }).count()) > 0);
// (The camera's aiming is its own test: catch straight from the spot.)
await page.evaluate(() => window.__huntCatchHere()); await page.waitForTimeout(2500);
const caught = /waiting to sync/.test(await page.locator("body").innerText());
await page.screenshot({ path: "tests/browser/.run/sc/offline-catch.png" });

check("caught with no signal: kept on the phone", caught, (await page.locator("body").innerText()).slice(0, 400));
check("the catch card says it counts once it syncs", /counts once it syncs/.test(await page.getByRole("dialog", { name: /^You caught/ }).innerText().catch(() => "")));
await page.mouse.click(195, 60); await page.waitForTimeout(800);
check("the field log says it's waiting for signal", /1 field note waiting for signal/.test(await page.getByRole("status", { name: "Field log" }).innerText().catch(() => "")));
// Pick up flour, still no signal.
await ctx.setGeolocation({ latitude: FLOUR[3], longitude: FLOUR[4], accuracy: 5 }); await page.waitForTimeout(4000);
await page.screenshot({ path: "tests/browser/.run/sc/offline-before-pick.png" });
await page.getByRole("button", { name: "Pick up" }).first().click({ timeout: 10000 }); await page.waitForTimeout(23000);
const keptBag = await page.evaluate(async () => (await (await import("/src/lib/field-log.ts")).keptBag())?.ingredients ?? null);
check("picked up with no signal: the flour's in the bag on the phone", (keptBag?.flour ?? 0) >= 1, keptBag);
const waiting = await page.evaluate(() => window.__fieldLog.useFieldLog.getState().notes.map((n) => n.kind));
check("three notes waiting: the catch, and the pickup's start and finish", JSON.stringify(waiting) === JSON.stringify(["catch", "pickup", "pickup"]), waiting);
await page.screenshot({ path: "tests/browser/.run/sc/offline-waiting.png" });
// Signal again: it all goes, in order.
await ctx.unroute(/\/_serverFn\//);
await page.evaluate(() => window.dispatchEvent(new Event("online"))); await page.waitForTimeout(9000);
const after = await page.evaluate(async () => ({ left: window.__fieldLog.useFieldLog.getState().notes.length, mine: (await (await import("/src/lib/hunt.ts")).mySpecimens()).map((s) => ({ kind: s.kind, id: s.id })), bag: await (await import("/src/lib/hunt.ts")).huntBag() }));
check("synced: nothing left waiting", after.left === 0, after.left);
check("…the catch is on the server", after.mine.some((s) => s.kind === target.kind && s.id.startsWith("cs-")), after.mine);
check("…and the flour's in the bag", (after.bag.ingredients.flour ?? 0) >= 1, after.bag.ingredients);
check("the hunt shows the real catch, not the stand-in", await page.evaluate(() => !document.body.innerText.includes("pending-")));
// One the server turns down: taken back, with why.
const turned = await page.evaluate(async () => {
  const f = window.__fieldLog;
  await f.addNote({ kind: "catch", at: Date.now(), label: "Caught a test", data: { spot: "osm:n999999", tile: "1/1", lat: 0, lon: 0, county: "" } });
  await f.flushFieldLog();
  return f.useFieldLog.getState().turned.map((t) => `${t.label}: ${t.why}`);
});
check("turned down: listed with why", turned.length === 1 && /Caught a test/.test(turned[0]), turned);
await page.waitForTimeout(600);
check("…and the bar says so", /didn.t count/.test(await page.getByRole("status", { name: "Field log" }).innerText().catch(() => "")));
const old = await page.evaluate(async () => {
  try { await (await import("/src/lib/hunt.ts")).cookBait({ data: { food: "Pasty", at: Date.now() - 4 * 86_400_000 } }); return "ok"; } catch (e) { return String(e.message); }
});
check("more than 3 days old: doesn't count", /more than 3 days/.test(old), old);
// Cooking and bait on the phone: the same rules as the server.
const phone = await page.evaluate(async () => {
  const fb = await import("/src/lib/field-bag.ts");
  const bag = { gear: {}, ingredients: { flour: 2, meat: 1, produce: 1 }, specials: { "Mine country rutabaga": 1 }, bait: {}, cooking: null, out: null, picked: [], day: Math.floor(Date.now() / 86_400_000), recipes: [] };
  const cooked = fb.cookHere(bag, "Pasty");
  const twice = typeof cooked === "string" ? cooked : fb.cookHere(cooked, "Pasty");
  const done = typeof cooked === "string" ? null : fb.settleBag(cooked, cooked.cooking.readyAt + 1);
  const none = fb.cookHere({ ...bag, ingredients: {} }, "Pasty");
  return { cooking: typeof cooked === "string" ? cooked : cooked.cooking?.food, flourLeft: typeof cooked === "string" ? null : cooked.ingredients.flour, twice, ready: done?.bait?.Pasty, none };
});
check("cooking with no signal: takes the ingredients and starts", phone.cooking === "Pasty" && phone.flourLeft === 1, phone);
check("…one thing on the stove at a time", /still cooking/.test(phone.twice), phone.twice);
check("…done: the bait's in the bag", phone.ready === 1, phone);
check("…and says what's missing", /You need/.test(phone.none), phone.none);
const cookAt = await page.evaluate(async () => { try { await (await import("/src/lib/hunt.ts")).cookBait({ data: { food: "Pasty", at: Date.now() - 30 * 60_000 } }); return "ok"; } catch (e) { return String(e.message); } });
check("the server takes a cook from half an hour ago (and checks the bag)", /You need/.test(cookAt), cookAt);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
