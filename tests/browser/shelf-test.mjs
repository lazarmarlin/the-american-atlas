import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 700)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const ft = (feet, north = true) => feet / 364000 * (north ? 1 : 1 / Math.cos(HOME.lat * Math.PI / 180));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation", "camera"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo|nominatim/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Shelf Tester" }) }), `shelf-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
const call = (fn, data) => page.evaluate(async ([fn, data]) => { try { const m = await import("/src/lib/hunt.ts"); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [fn, data]);
const kinds = await page.evaluate(async () => { const c = await import("/src/lib/cryptids.ts"); const pick = (b, t) => c.CREATURES.find((x) => x.body === b && x.tier === t && !x.sacred)?.id; return { biped: pick("biped", "legendary") ?? pick("biped", "regional"), winged: pick("winged", "common") ?? pick("winged", "regional"), hound: pick("hound", "common") ?? pick("hound", "regional") }; });
// 1. Specimens and charms.
await call("devShelf", { kind: kinds.biped, n: 2 });
await call("devShelf", { kind: kinds.winged, n: 1 });
let sh = await call("craftCharm", { kind: kinds.biped });
check("make a charm: uses one specimen, takes ~20 min", sh.ok?.relics.find((r) => r.kind === kinds.biped)?.n === 1 && sh.ok.charms.length === 1 && sh.ok.charms[0].readyAt - Date.now() > 18 * 60_000, sh);
const early = await call("wearCharm", { id: sh.ok.charms[0].id, on: true });
check("can't wear it before it's finished", /isn't finished/.test(early.err ?? ""), early);
await call("devShelf", { kind: kinds.hound, charm: true });
sh = await call("devShelf", { kind: kinds.winged, charm: true });
const ready = sh.ok.charms.filter((c) => c.readyAt <= Date.now());
const w1 = await call("wearCharm", { id: ready[0].id, on: true });
const w2 = await call("wearCharm", { id: ready[1].id, on: true });
check("level 1: one charm slot (a second is refused)", w1.ok?.charms.filter((c) => c.worn).length === 1 && /You can wear 1 charm/.test(w2.err ?? ""), { w1: w1.ok?.slots, w2 });
const eff = await page.evaluate(async (k) => { const h = await import("/src/lib/hunt-charms.ts"); return { e: h.effectsOf([k]), words: h.charmWords((await import("/src/lib/cryptids.ts")).creatureById.get(k)) }; }, ready[0].kind);
check("the worn charm's effects: XP boost and its own power", eff.e.xp > 0 && Object.entries(eff.e).filter(([k, v]) => k !== "xp" && v > 0).length === 1 && eff.words.power, eff);
const board = await call("huntBoard");
check("leaderboard shows the charm you wear", board.ok?.[0]?.charms?.length === 1, board.ok?.[0]);
// 2. A catch while wearing: charm XP.
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const spots = []; for (let i = 0; i < 80; i++) spots.push([`osm:n${300000 + i}`, ["woods", "park", "water", "high"][i % 4], `Spot ${i}`, +(HOME.lat + ft(40 + (i % 8) * 30)).toFixed(5), +(HOME.lon + ft((i % 10) * 30, false)).toFixed(5)]);
const supplies = [["osm:n399999", "plaster-kit", "Ace Hardware", +(HOME.lat + ft(10)).toFixed(5), HOME.lon]];
await call("devHuntSpots", { tile, spots, supplies });
const plan = await page.evaluate(async ([spots]) => { const c = await import("/src/lib/cryptids.ts"); const s = await import("/src/lib/hunt-states.ts"); const g = await import("/src/lib/hunt-supplies.ts"); return c.spawnsFor(spots, c.windowOf(Date.now()), s.huntStateOf, undefined, false, 1).filter((x) => !g.gearFor(x.creature).length && !x.creature.sacred).map((x) => ({ spot: x.spot, tier: x.creature.tier })); }, [spots]);
const before = (await call("huntLevel")).ok;
const caught = await call("catchCryptid", { spot: plan[0].spot[0], tile, lat: plan[0].spot[3], lon: plan[0].spot[4], accuracy: 5 });
const after = (await call("huntLevel")).ok;
check("catching while wearing a charm: bonus XP on top", caught.ok && after.parts.extra > before.parts.extra, { before: before.parts, after: after.parts, caught: caught.err });
// 3. Search a spot where something you're not ready for is.
const gated = await page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts"); const st = await import("/src/lib/hunt-states.ts");
  // A legendary near a spot this window (level 1 can't catch it).
  for (const leg of c.CREATURES.filter((x) => x.tier === "legendary" && x.point && !x.sacred)) {
    const spot = ["osm:n777" + leg.id.length, "woods", "Legend spot", +(leg.point[0] + 0.0005).toFixed(5), +leg.point[1].toFixed(5)];
    const at99 = c.spawnsFor([spot], c.windowOf(Date.now()), st.huntStateOf, undefined, false, 99);
    const at1 = c.spawnsFor([spot], c.windowOf(Date.now()), st.huntStateOf, undefined, false, 1);
    if (at99.length && at99[0].creature.tier === "legendary" && !at1.length) return { spot, tile: c.huntTile(spot[3], spot[4]), kind: leg.id };
  }
  return null;
});
if (gated) {
  await call("devHuntSpots", { tile: gated.tile, spots: [gated.spot], supplies: [] });
  const s1 = await call("searchTraces", { spot: gated.spot[0], tile: gated.tile, lat: gated.spot[3], lon: gated.spot[4], reason: "gated" });
  const s2 = await call("searchTraces", { spot: gated.spot[0], tile: gated.tile, lat: gated.spot[3], lon: gated.spot[4], reason: "gated" });
  check("search where a legendary you can't catch is: it's that creature; once a window", s1.ok?.kind === gated.kind && /already searched/.test(s2.err ?? ""), { s1, s2 });
} else console.log("(skip: no legendary out right now)");
const nothing = await call("searchTraces", { spot: spots[79][0], tile, lat: spots[79][3], lon: spots[79][4], reason: "gated" });
check("search an empty spot: nothing to find", /nothing to find|already/.test(nothing.err ?? "") || nothing.ok, nothing);
// 4. The Shelf screen.
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.screenshot({ path: "tests/browser/.run/cam/hunt-icons.png" });
await page.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await page.getByRole("button", { name: /^Journal/ }).first().click({ timeout: 2500 }).catch(() => {}); await page.getByRole("button", { name: "Shelf" }).click(); await page.waitForTimeout(1500);
const shelfText = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="The Shelf"]')?.innerText);
check("the Shelf: jars counted, charms listed with Wear/Take off", /2 of \d+ jars/.test(shelfText) && /wearing 1 of 1/i.test(shelfText) && /Take off/.test(shelfText) && /Wear\b/.test(shelfText), shelfText?.slice(0, 600));
await page.screenshot({ path: "tests/browser/.run/cam/shelf.png" });
const jarBtn = page.locator('[role="dialog"][aria-label="The Shelf"] button[aria-label*="×1"]').first();
await jarBtn.click(); await page.waitForTimeout(500);
const jar = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].at(-1).innerText);
check("a jar: what it is, how many, what its charm does, Make a charm", /in the jar/.test(jar) && /A charm from it/i.test(jar) && /Make a charm/.test(jar), jar);
await page.screenshot({ path: "tests/browser/.run/cam/jar.png" });
await page.getByRole("button", { name: /Make a charm/ }).click(); await page.waitForTimeout(1200);
const after2 = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="The Shelf"]')?.innerText);
check("made: the charm's building", /Making a .* charm: ready in/.test(after2) && /\d+ min/.test(after2), after2?.slice(0, 300));
await page.getByRole("button", { name: "Close" }).first().click(); await page.waitForTimeout(500);
// 5. Pickup pop-up with the little shop.
await page.getByRole("button", { name: /Pick up/ }).first().click().catch(() => {});
await page.waitForTimeout(1500);
const scene = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label^="Picking up at"]')?.innerText);
check("pickup pop-up: the shop, a funny line, a countdown", /Ace Hardware/.test(scene ?? "") && /\d+s · stay close/.test(scene ?? ""), scene);
await page.screenshot({ path: "tests/browser/.run/cam/pickup-scene.png" });
await page.waitForTimeout(20500);
const got = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label^="Picking up at"]')?.innerText);
check("then: Got plaster cast kit!", /Got plaster cast kit!/i.test(got ?? ""), got);
await page.screenshot({ path: "tests/browser/.run/cam/pickup-got.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
