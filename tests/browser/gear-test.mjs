// Cryptid Hunt gear and bait: supply places in the tile file, 20-second pickups (server-checked),
// gear needed and used up on a catch, food places hand out regional bait, bait calls a creature.
import http from "node:http";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 700)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const ft = (feet, north = true) => feet / 364000 * (north ? 1 : 1 / Math.cos(HOME.lat * Math.PI / 180));

// Stand-in Overpass: a park, a fire station (moved to the park), a visitor center, a hardware store, a school-side diner (dropped), restaurants.
const osm = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    if (req.method === "GET") body = "data=" + encodeURIComponent(new URL(req.url, "http://x").searchParams.get("data") ?? "");
    const q = decodeURIComponent(new URLSearchParams(body).get("data") ?? "");
    const m = /bbox:([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/.exec(q);
    const [s0, w0, n0, e0] = m ? m.slice(1).map(Number) : [0, 0, 0, 0];
    const c = { lat: (s0 + n0) / 2, lon: (w0 + e0) / 2 };
    const els = [
      { type: "way", id: 1, center: { lat: c.lat, lon: c.lon }, tags: { leisure: "park", name: "Town Park" } },
      { type: "node", id: 2, lat: c.lat + 400 / 364000, lon: c.lon, tags: { amenity: "fire_station", name: "Station 3" } },
      { type: "node", id: 3, lat: c.lat + 0.01, lon: c.lon, tags: { tourism: "information", information: "office", name: "Visitor Center" } },
      { type: "node", id: 4, lat: c.lat - 0.01, lon: c.lon, tags: { shop: "hardware", name: "Ace" } },
      { type: "node", id: 5, lat: c.lat + 0.02, lon: c.lon, tags: { amenity: "school", name: "School" } },
      { type: "node", id: 6, lat: c.lat + 0.02 + 100 / 364000, lon: c.lon, tags: { amenity: "restaurant", name: "School Diner" } },
      { type: "node", id: 7, lat: c.lat - 0.02, lon: c.lon, tags: { amenity: "restaurant", name: "Supper Club" } },
      { type: "node", id: 8, lat: c.lat - 0.02 + 50 / 364000, lon: c.lon, tags: { amenity: "cafe", name: "Too Close Cafe" } },
      { type: "node", id: 9, lat: c.lat + 0.3, lon: c.lon + 0.3, tags: { power: "plant", name: "Far Plant" } },
    ];
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ elements: els }));
  });
});
await new Promise((r) => osm.listen(8099, "127.0.0.1", r));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "gearhead" }) }), `gear-${Date.now().toString(36)}@test.dev`);
// No daily delivery crate in the middle of the test (it hands out gear).
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) } } }, [mod, fn, data]);
const H = "/src/lib/hunt.ts";

// 1. The tile file from Overpass has supplies.
const area = await page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts"); const h = await import("/src/lib/hunt.ts");
  const tile = c.huntTile(43.1 + Math.random() * 0.3, -90.2 - Math.random() * 0.3);
  const res = await h.huntSpots({ data: { tiles: [tile] } });
  const url = res.links[tile];
  return { tile, url, file: url ? await (await fetch(url)).json() : null, res };
});
const sup = area.file?.supplies ?? [];
check("the area's file on R2 has spots and supplies (new tiles3 path)", /tiles3/.test(area.url ?? "") && area.file?.spots?.length >= 1 && sup.length >= 3, area);
check("visitor center → binoculars, hardware → plaster kit", sup.some((s) => s[1] === "binoculars" && s[2] === "Visitor Center") && sup.some((s) => s[1] === "plaster-kit"), sup);
const fire = sup.find((s) => s[1] === "thermal");
check("the fire station's thermal camera is handed out at the park nearby", fire && fire[2] === "Town Park" && /fire station/.test(fire[5] ?? ""), fire);
const ings = sup.filter((s) => ["flour", "meat", "fish", "produce", "sugar"].includes(s[1]));
check("places to eat hand out ingredients (restaurant → meat, cafe → sugar); one next to a school is left out", !sup.some((s) => s[2] === "School Diner") && ings.some((s) => s[1] === "meat" && s[2] === "Supper Club") && ings.some((s) => s[1] === "sugar"), ings);
check("a power plant with no public place nearby hands nothing out", !sup.some((s) => /Far Plant/.test(s[5] ?? "")), sup);

// 2. Seed my area: spots and supplies right here.
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const spots = [];
for (let i = 0; i < 40; i++) spots.push([`osm:n${100000 + i}`, ["woods", "park", "water", "high"][i % 4], `Spot ${i}`, +(HOME.lat + ft(30 + (i % 5) * 8)).toFixed(5), +(HOME.lon + ft((i % 7) * 6, false)).toFixed(5)]);
const kinds = ["binoculars", "night-vision", "thermal", "trail-cam", "plaster-kit", "newspaper"];
const supplies = kinds.map((k, i) => [`osm:n${300000 + i}`, k, `Gear ${k}`, +(HOME.lat + ft(10 + i * 5)).toFixed(5), HOME.lon]);
const INGS = ["flour", "meat", "fish", "produce", "sugar"];
for (let i = 0; i < 15; i++) supplies.push([`osm:n${400000 + i}`, INGS[i % 5], `Diner ${i}`, +(HOME.lat - ft(10 + i * 4)).toFixed(5), HOME.lon]);
supplies.push(["osm:n500000", "binoculars", "Far Gear", +(HOME.lat + 0.01).toFixed(5), HOME.lon]);
supplies.push(["osm:n400099", "flour", "Corner Bakery", +(HOME.lat + ft(5)).toFixed(5), HOME.lon]);
check("seed (dev)", !(await call(H, "devHuntSpots", { tile, spots, supplies })).err);
const where = { tile, lat: HOME.lat, lon: HOME.lon, accuracy: 8 };

// 3. Pickups.
const far = await call(H, "pickUp", { ...where, supply: "osm:n500000", phase: "start" });
check("too far to pick up: refused", /closer/i.test(far.err ?? ""), far);
const st = await call(H, "pickUp", { ...where, supply: "osm:n300000", phase: "start" });
check("start a pickup", st.ok?.startedAt > 0, st);
const early = await call(H, "pickUp", { ...where, supply: "osm:n300000", phase: "finish" });
check("finishing right away: refused (20 seconds)", /20 seconds/.test(early.err ?? ""), early);
// Start the others now so they're all ready after one wait.
for (const id of ["osm:n300001", "osm:n300002", "osm:n300003", "osm:n300004", "osm:n300005"]) await call(H, "pickUp", { ...where, supply: id, phase: "start" });
await page.waitForTimeout(20_500);
const got = await call(H, "pickUp", { ...where, supply: "osm:n300000", phase: "finish" });
check("after 20 seconds: binoculars in the bag", got.ok?.items?.[0] === "gear:binoculars" && got.ok?.bag?.gear?.binoculars === 1, got);
const twice = await call(H, "pickUp", { ...where, supply: "osm:n300000", phase: "start" });
check("the same place again today: refused", /today/.test(twice.err ?? ""), twice);
for (const id of ["osm:n300001", "osm:n300002", "osm:n300003", "osm:n300004", "osm:n300005"]) await call(H, "pickUp", { ...where, supply: id, phase: "finish" });
const bag1 = (await call(H, "huntBag")).ok;
check("one of each gear now", kinds.every((k) => bag1?.gear?.[k] === 1) && bag1.picked.length === 6, bag1);

// 4. Gear needed on a catch, used up.
const plan = await page.evaluate(async ([spots]) => {
  const c = await import("/src/lib/cryptids.ts"); const s = await import("/src/lib/hunt-states.ts"); const g = await import("/src/lib/hunt-supplies.ts");
  return c.spawnsFor(spots, c.windowOf(Date.now()), s.huntStateOf, undefined, false, 1).filter((x) => x.creature.tier !== "legendary").map((x) => ({ spot: x.spot[0], kind: x.creature.id, gear: g.gearFor(x.creature) }));
}, [spots]);
const withGear = plan.find((p) => p.gear.length === 1);
const catch1 = withGear ? await call(H, "catchCryptid", { ...where, spot: withGear.spot }) : { err: "no spawn with gear" };
const bag2 = (await call(H, "huntBag")).ok;
check(`a catch with gear (${withGear?.gear}) works and uses it up`, catch1.ok?.kind === withGear?.kind && bag2?.gear?.[withGear.gear[0]] === undefined, { catch1, bag2, withGear });
const needsSame = plan.find((p) => p !== withGear && p.gear.length && p.gear.includes(withGear?.gear[0]));
if (needsSame) {
  const refused = await call(H, "catchCryptid", { ...where, spot: needsSame.spot });
  // The weather (snow, frozen lakes) can put a different creature at that spot than the plan above
  // expects; if what turned up needs none of that gear, this check has nothing to say.
  const got = refused.ok ? await page.evaluate(async ([k]) => { const c = await import("/src/lib/cryptids.ts"); const g = await import("/src/lib/hunt-supplies.ts"); return g.gearFor(c.creatureById.get(k)); }, [refused.ok.kind]) : null;
  if (got && !got.includes(withGear.gear[0])) console.log(`SKIP the next one needing that gear (the weather put a ${refused.ok.kind} there instead)`);
  else check("the next one needing that gear: refused, says what's needed", /You'll need/.test(refused.err ?? ""), refused);
} else console.log("(skip: no second spawn needing the same gear this window)");

// 5. Ingredients → cook (20 min) → bait → set out → what comes.
for (let i = 0; i < 15; i++) await call(H, "pickUp", { ...where, supply: `osm:n${400000 + i}`, phase: "start" });
await page.waitForTimeout(20_500);
let lastPick;
for (let i = 0; i < 15; i++) lastPick = await call(H, "pickUp", { ...where, supply: `osm:n${400000 + i}`, phase: "finish" });
const pantry = (await call(H, "huntBag")).ok;
check("15 places to eat: 3 of each ingredient, plus local specialties", INGS.every((k) => pantry?.ingredients?.[k] === 3) && Object.keys(pantry?.specials ?? {}).length >= 1, { pantry, lastPick });
const plan2 = await page.evaluate(async ([spots, pantry]) => {
  const g = await import("/src/lib/hunt-supplies.ts"); const r = await import("/src/lib/hunt-recipes.ts");
  const later = Date.now() + 20 * 60_000 + g.BAIT_ARRIVES_MS;
  for (const [food, rec] of Object.entries(r.RECIPES)) {
    if (rec.special && !pantry.specials[rec.special]) continue;
    if (!Object.entries(rec.needs).every(([k, n]) => (pantry.ingredients[k] ?? 0) >= n)) continue;
    for (const spot of spots) if (g.baitCallers(food, spot, "WI", later, () => false).length) return { food, spot: spot[0], special: rec.special };
  }
  return null;
}, [spots, pantry]);
check("something cookable here would draw a creature", Boolean(plan2), pantry);
if (plan2) {
  const cooking = await call(H, "cookBait", { food: plan2.food });
  check(`cook ${plan2.food}: ingredients used, 20 minutes on the stove`, cooking.ok?.cooking?.food === plan2.food && cooking.ok.cooking.readyAt - Date.now() > 19 * 60_000 && (!plan2.special || !cooking.ok.specials[plan2.special] || cooking.ok.specials[plan2.special] < pantry.specials[plan2.special]), cooking);
  const second = await call(H, "cookBait", { food: plan2.food });
  check("one dish at a time", /still cooking/.test(second.err ?? ""), second);
  await call(H, "devAgeBait", { minutes: 21 });
  const cooked = (await call(H, "huntBag")).ok;
  check("20 minutes later: bait in the bag", cooked?.bait?.[plan2.food] === 1 && !cooked.cooking, cooked);
  const set = await call(H, "setBait", { ...where, food: plan2.food, spot: plan2.spot });
  check("set it out: one bait out, who's coming is a secret", set.ok?.out?.food === plan2.food && set.ok.out.kind === null && !set.ok.bait?.[plan2.food], set);
  const second2 = await call(H, "setBait", { ...where, food: plan2.food, spot: plan2.spot });
  check("a second bait while one's out: refused", /already got bait out|out of/.test(second2.err ?? ""), second2);
  const tooSoon = await call(H, "catchCryptid", { lat: HOME.lat, lon: HOME.lon, accuracy: 8, bait: set.ok?.out?.id });
  check("catching before it arrives: refused", /isn't here yet/.test(tooSoon.err ?? ""), tooSoon);
  await call(H, "devAgeBait", { minutes: 16 });
  const arrived = (await call(H, "huntBag")).ok;
  check("15 minutes later it's arrived (and named)", Boolean(arrived?.out?.kind), arrived?.out);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
  const panel = await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText();
  check("the hunt shows something came for the bait", new RegExp(`Something came for the ${plan2.food.toLowerCase()}`).test(panel), panel);
  await page.screenshot({ path: "tests/browser/.run/gear-bait.png" });
  const need = await page.evaluate(async (k) => (await import("/src/lib/hunt-supplies.ts")).gearFor((await import("/src/lib/cryptids.ts")).creatureById.get(k)), arrived?.out?.kind);
  const have = (await call(H, "huntBag")).ok?.gear ?? {};
  const bc = await call(H, "catchCryptid", { lat: HOME.lat, lon: HOME.lon, accuracy: 8, bait: arrived?.out?.id });
  if (need.every((k) => have[k])) check("caught what came to the bait", bc.ok?.kind === arrived?.out?.kind && bc.ok.spotId.startsWith("bait:"), bc);
  else check("what came needs gear you don't have: refused, bait still out", /You'll need/.test(bc.err ?? "") && (await call(H, "huntBag")).ok?.out?.id === arrived?.out?.id, bc);
}

// Migration: Bigfoot winters in Florida.
const mig = await page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts");
  const b = c.creatureById.get("bigfoot");
  return { jan: c.statesNow(b, Date.UTC(2027, 0, 15)), jul: c.statesNow(b, Date.UTC(2027, 6, 15)), coyote: [1, 4, 8, 11].map((m) => c.statesNow(c.creatureById.get("route-66-road-coyote"), Date.UTC(2027, m - 1, 10))) };
});
check("Bigfoot is in Florida in January, back home in July", mig.jan?.join() === "FL" && mig.jul?.includes("WA"), mig);
const passing = await page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts");
  // A trailhead in Texas, on Bigfoot's way to Florida, across January (day windows); and the same in July.
  const spot = ["osm:n777", "woods", "Pass", 31.0, -97.5];
  const count = (month) => { let n = 0, any = 0; for (let d = 1; d <= 28; d++) for (let h = 0; h < 24; h += 2) { const t = Date.UTC(2027, month, d, h + 6); const w = c.windowOf(t); const s = c.spawnsFor([spot], w, () => "TX", t); if (s.length) any++; if (s.some((x) => x.creature.id === "bigfoot")) n++; } return { n, any }; };
  return { jan: count(0), jul: count(6) };
});
check("in January Bigfoot can turn up in Texas on its way to Florida, but rarely; never in July", passing.jan.n > 0 && passing.jan.n < passing.jan.any * 0.2 && passing.jul.n === 0, passing);
const strays = await page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts");
  // A trailhead in Nevada (next door to Bigfoot's home) in July, and one in Kansas (not next door).
  const count = (lat, lon, st) => { const spot = ["osm:n778", "woods", "Stray", lat, lon]; let n = 0, any = 0; for (let d = 1; d <= 28; d++) for (let h = 0; h < 24; h += 2) { const t = Date.UTC(2027, 6, d, h + 6); const s = c.spawnsFor([spot], c.windowOf(t), () => st, t); if (s.length) any++; if (s.some((x) => x.creature.id === "bigfoot")) n++; } return { n, any }; };
  return { nv: count(39.5, -119.8, "NV"), ks: count(38.5, -98, "KS"), floridaNeighbors: c.straysNow(c.creatureById.get("bigfoot"), Date.UTC(2027, 0, 15)) };
});
check("Bigfoot strays into Nevada (next door) now and then in July, never Kansas; in January its neighbors are Florida's", strays.nv.n > 0 && strays.nv.n < strays.nv.any * 0.25 && strays.ks.n === 0 && strays.floridaNeighbors.includes("GA") && strays.floridaNeighbors.includes("AL"), strays);
check("the Route 66 coyote moves along the road month by month", mig.coyote[0].join() === "IL" && mig.coyote[3].join() === "CA", mig.coyote);

// 6. The UI: pick up and the bag.
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
const pickBtn = page.getByRole("button", { name: "Pick up" });
check("standing at a supply: a Pick up button", (await pickBtn.count()) >= 1, await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText());
const dots = await page.evaluate(() => { const m = window.__atlasMap; return m?.getLayer("hunt-supplies") ? m.getSource("hunt-marks").serialize().data.features.filter((f) => ["gear", "food", "bait"].includes(f.properties.kind)).length : -1; });
check("gear and bait places are dots on the map", dots > 0, dots);
if (await pickBtn.count()) {
  await pickBtn.first().click(); await page.waitForTimeout(3000);
  check("picking up shows a countdown", (await page.getByRole("progressbar", { name: "Picking up" }).count()) === 1);
  await page.screenshot({ path: "tests/browser/.run/gear-picking.png" });
  await page.waitForTimeout(19_000);
  const after = await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText();
  check("and then: got it", /Got /.test(after), after);
}
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
const bagText = await page.getByRole("dialog", { name: "Basecamp" }).innerText();
check("the bag lists gear, the pantry, recipes and bait", /Binoculars/.test(bagText) && /visitor centers/.test(bagText) && /PANTRY/i.test(bagText) && /COOK/i.test(bagText) && /BAIT/i.test(bagText), bagText.slice(0, 500));
await page.getByRole("dialog", { name: "Basecamp" }).getByText("Pantry", { exact: false }).first().scrollIntoViewIfNeeded().catch(() => {});
await page.screenshot({ path: "tests/browser/.run/gear-pantry.png" });
await page.getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(300);
await page.getByRole("button", { name: "Field guide" }).click(); await page.waitForTimeout(600);
await page.getByRole("dialog", { name: "Field guide" }).getByRole("button", { name: /Unknown creature \(WA, OR, CA, ID\)/ }).first().click(); await page.waitForTimeout(1500);
const mapSec = page.getByRole("region", { name: "Where it travels" });
const mapText = (await mapSec.count()) ? await mapSec.innerText() : "";
check("an unseen regional's page shows where it travels and when", /Jan–Feb/.test(mapText) && /Florida/.test(mapText) && (await mapSec.locator("svg path").count()) > 40, mapText);
await mapSec.screenshot({ path: "tests/browser/.run/migration-map.png" }).catch(() => {});
await page.screenshot({ path: "tests/browser/.run/gear-bag.png", fullPage: true });
await page.getByRole("dialog", { name: "Unknown creature" }).getByRole("button", { name: "Back" }).click().catch(() => {});
await page.screenshot({ path: "tests/browser/.run/gear-end.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close(); osm.close();
process.exit(fails ? 1 : 0);
