// Cryptid Hunt MVP: spots by tile (OpenStreetMap stand-in, schools filtered), spawns the same on phone and server,
// tracks on the map, sighting within 100 ft, Catch it → specimen card, field guide, server checks, badges.
import http from "node:http";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };

// Rhinelander, WI (Hodag country). A stand-in Overpass that answers for any box.
const HOME = { lat: 45.6366, lon: -89.4121 };
const ft = (feet, north = true) => feet / 364000 * (north ? 1 : 1 / Math.cos(HOME.lat * Math.PI / 180));
let overpassAsks = 0;
let failOsm = false;
let slowOsm = 0;
const osm = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") { res.setHeader("Access-Control-Allow-Headers", "*"); res.end(); return; }
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    if (req.method === "GET") body = "data=" + encodeURIComponent(new URL(req.url, "http://x").searchParams.get("data") ?? "");
    overpassAsks++;
    if (failOsm) { res.statusCode = 429; res.setHeader("content-type", "text/html"); res.end("<html><body><p>Too Many Requests</p></body></html>"); return; }
    const q = decodeURIComponent(new URLSearchParams(body).get("data") ?? "");
    const m = /bbox:([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/.exec(q);
    const [s0, w0, n0, e0] = m ? m.slice(1).map(Number) : [0, 0, 0, 0];
    const c = { lat: (s0 + n0) / 2, lon: (w0 + e0) / 2 };
    const els = [];
    // A trailhead with a school right beside it (dropped), a viewpoint and a park (kept).
    els.push({ type: "node", id: 9001, lat: c.lat + 0.01, lon: c.lon, tags: { highway: "trailhead", name: "School Trail" } });
    els.push({ type: "node", id: 9002, lat: c.lat + 0.01 + 200 / 364000, lon: c.lon, tags: { amenity: "school", name: "Elementary" } });
    els.push({ type: "node", id: 9003, lat: c.lat - 0.01, lon: c.lon, tags: { tourism: "viewpoint", name: "Lookout" } });
    els.push({ type: "way", id: 9004, center: { lat: c.lat - 0.02, lon: c.lon + 0.01 }, tags: { leisure: "park", name: "Pioneer Park" } });
    const send = () => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ elements: els })); };
    if (slowOsm) setTimeout(send, slowOsm); else send();
  });
});
await new Promise((r) => osm.listen(8099, "127.0.0.1", r));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "hunter" }) }), `hunter-${Date.now().toString(36)}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) } } }, [mod, fn, data]);

// Catching opens the cryptid camera: look around (drag) until it's in frame, then take the shot.
const catchOnCamera = async () => {
  await page.getByRole("button", { name: "Catch it" }).click(); await page.waitForTimeout(2500);
  if (!(await page.getByRole("dialog", { name: "Cryptid camera" }).count())) return;
  // Look down for tracks, follow them the way they head, wait for it to look up, then follow the
  // arrows until it's in frame.
  const cam = page.getByRole("dialog", { name: "Cryptid camera" });
  const drag = async (dx) => { await page.mouse.move(195, 400); await page.mouse.down(); await page.mouse.move(195 + dx, 400, { steps: 8 }); await page.mouse.up(); };
  let calm = 0;
  for (let i = 0; i < 90 && calm < 3; i++) {
    if (!(await cam.count())) return;
    const text = await cam.innerText();
    const l = await page.locator('[aria-label="Cryptid camera"] svg.lucide-chevron-left').count();
    const r = await page.locator('[aria-label="Cryptid camera"] svg.lucide-chevron-right').count();
    const head = /head off to the (left|right)/.exec(text)?.[1];
    if (l || r) { calm = 0; await drag(l ? 120 : -120); }
    else if (head) { calm = 0; await drag(head === "left" ? 120 : -120); }
    else if (/Look down|They stop here|Look up|Look UP/.test(text)) calm = 0;
    else calm++;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1200);
  for (let i = 0; i < 2 && (await page.getByRole("dialog", { name: "Cryptid camera" }).count()); i++) { await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(2500); }
};
const C = "/src/lib/cryptids.ts";

// Spots: 40 trailheads/parks right around you (some will have something this window), and a few 0.3 mi out.
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const spots = [];
for (let i = 0; i < 40; i++) spots.push([`osm:n${100000 + i}`, i % 2 ? "woods" : "park", `Spot ${i}`, +(HOME.lat + ft(30 + (i % 5) * 8)).toFixed(5), +(HOME.lon + ft((i % 7) * 6, false)).toFixed(5)]);
for (let i = 0; i < 20; i++) spots.push([`osm:n${200000 + i}`, "woods", `Far ${i}`, +(HOME.lat + 0.0045 + i * 0.0001).toFixed(5), HOME.lon]);
check("seed hunt spots (dev)", !(await call("/src/lib/hunt.ts", "devHuntSpots", { tile, spots })).err);

// Same spawns on the phone as the formula says.
const spawned = await page.evaluate(async ([spots]) => {
  const c = await import("/src/lib/cryptids.ts"); const s = await import("/src/lib/hunt-states.ts");
  const list = c.spawnsFor(spots, c.windowOf(Date.now()), s.huntStateOf, Date.now());
  const bad = list.filter((x) => x.creature.tier !== "legendary" && (!x.creature.habitats.includes(x.spot[1]) || (x.creature.states && !x.creature.states.includes("WI")) || !c.whenOk(x.creature.when, c.sunHour(Date.now(), x.spot[4])))).map((x) => [x.creature.id, x.spot[1]]);
  return { bad, n: list.length, kinds: [...new Set(list.map((x) => x.creature.id))], state: s.huntStateOf(45.6366, -89.4121), near: list.filter((x) => !x.spot[2].startsWith("Far")).map((x) => x.spot[0]) };
}, [spots]);
check("the state lookup says Wisconsin", spawned.state === "WI", spawned);
check("about a third of spots have something", spawned.n >= 10 && spawned.n <= 35, spawned);
check("every spawn fits its spot's habitat, state (WI) and time of day", spawned.bad.length === 0 && spawned.kinds.length > 0, spawned);

// Server checks before the UI.
const someNear = spawned.near[0];
const tooFar = await call("/src/lib/hunt.ts", "catchCryptid", { spot: someNear, tile, lat: HOME.lat + 0.01, lon: HOME.lon });
check("too far: refused", /closer/i.test(tooFar.err ?? ""), tooFar);
const fast = await call("/src/lib/hunt.ts", "catchCryptid", { spot: someNear, tile, lat: HOME.lat, lon: HOME.lon, mph: 30 });
check("too fast: refused", /fast/i.test(fast.err ?? ""), fast);
const empty = spots.find((s) => !spawned.near.includes(s[0]) && !s[2].startsWith("Far"));
const nothing = await call("/src/lib/hunt.ts", "catchCryptid", { spot: empty[0], tile, lat: empty[3], lon: empty[4] });
check("a spot with nothing this window: refused", /nothing/i.test(nothing.err ?? ""), nothing);
const ghost = await call("/src/lib/hunt.ts", "catchCryptid", { spot: "osm:n999999999", tile, lat: HOME.lat, lon: HOME.lon });
check("a made-up spot: refused", Boolean(ghost.err), ghost);

// The hunt in the app. A creature that takes gear (a trail cam, night vision…) is caught differently:
// leave those spots out here, so the nearest is one you catch on the spot.
const camSpots = await page.evaluate(async ([spots]) => { const c = await import("/src/lib/cryptids.ts"); const s = await import("/src/lib/hunt-states.ts"); const w = c.windowOf(Date.now()); const out = new Set(); for (const win of [w, w - 1]) for (const lv of [1, undefined]) for (const x of c.spawnsFor(spots, win, s.huntStateOf, undefined, false, lv)) if (x.creature.gear) out.add(x.spot[0]); return [...out]; }, [spots]);
if (camSpots.length) await call("/src/lib/hunt.ts", "devHuntSpots", { tile, spots: spots.filter((p) => !camSpots.includes(p[0])) });
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
const status = await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText();
check("the hunt opens and finds something here", /Something's here/.test(status), status);
const marks = await page.evaluate(() => { const m = window.__atlasMap; return m?.getLayer("hunt-areas") ? m.getSource("hunt-marks").serialize().data.features?.length ?? 0 : -1; });
check("tracks are drawn on the map", marks > 0, marks);
await page.screenshot({ path: "tests/browser/.run/hunt-here.png" });
await catchOnCamera();
// A missed shot can leave it there: one more go.
if (!(await page.getByRole("dialog", { name: /^You caught/ }).count()) && (await page.getByRole("button", { name: "Catch it" }).count())) await catchOnCamera();
const reveal = page.getByRole("dialog", { name: /^You caught/ });
check("catching shows the specimen card", (await reveal.count()) === 1, await page.evaluate(() => document.body.innerText.slice(0, 400)));
await page.screenshot({ path: "tests/browser/.run/hunt-card.png" });
const card = await reveal.innerText();
check("the card has traits, the place and the county", /Spot \d+/.test(card) && /Oneida/.test(card) && /WI/.test(card), card);
await page.getByRole("button", { name: "Into the field guide" }).click(); await page.waitForTimeout(400);
const mine = (await call("/src/lib/hunt.ts", "mySpecimens")).ok ?? [];
check("saved on the server", mine.length === 1 && mine[0].state === "WI" && mine[0].traits?.size, mine);

{ const m = mine[0]; const want = await page.evaluate(async (m) => { const { catchSeed, sizeTraitFor, creatureById } = await import("/src/lib/cryptids.ts"); return sizeTraitFor(creatureById.get(m.kind), catchSeed(m.spotId, m.win, m.kind)); }, m);
  check("the catch's size is the seeded one (what the camera showed)", m && m.traits.size === want, { got: m?.traits, want }); }
// The same one again: refused.
const again = await call("/src/lib/hunt.ts", "catchCryptid", { spot: mine[0] ? spots.find((s) => s[3] === mine[0].lat && s[4] === mine[0].lon)?.[0] : "", tile, lat: HOME.lat, lon: HOME.lon });
check("the same one twice: refused", /already/i.test(again.err ?? ""), again);

// Field guide.
await page.getByRole("button", { name: "Field guide" }).click(); await page.waitForTimeout(600);
const guide = page.getByRole("dialog", { name: "Field guide" });
const gtext = await guide.innerText();
check("field guide: 1 seen, silhouettes for the rest", /1 of \d+ seen/.test(gtext) && /\?\?\?/.test(gtext), gtext.slice(0, 200));
await page.screenshot({ path: "tests/browser/.run/hunt-guide.png" });
const kindName = (await page.evaluate(async (k) => (await import("/src/lib/cryptids.ts")).creatureById.get(k).name, mine[0]?.kind));
await guide.getByRole("button", { name: kindName, exact: true }).click(); await page.waitForTimeout(400);
const ptext = await page.getByRole("dialog", { name: kindName }).innerText();
check("its page: legend, range and the specimen", /Range · 1 state, 1 county/i.test(ptext) && /Oneida County, WI/.test(ptext) && /Best/.test(ptext), ptext.slice(0, 400));
await page.screenshot({ path: "tests/browser/.run/hunt-page.png" });

// Badges.
const badges = (await call("/src/lib/badges.ts", "listBadgeProgress")).ok ?? [];
check("a Cryptids badge group, with First sighting earned", badges.some((b) => b.group === "Cryptids" && b.id === "cryptid:first" && b.earned), badges.filter((b) => b.group === "Cryptids"));

// A new area: the server looks it up (the City squares Overpass code), saves it to R2, and hands out a link.
const askArea = (tile) => page.evaluate(async (tile) => {
  try {
    const h = await import("/src/lib/hunt.ts");
    const res = await h.huntSpots({ data: { tiles: [tile] } });
    const url = res.links[tile];
    if (!url) return { res, spots: null };
    const file = await (await fetch(url)).json();
    // The area file: { spots, supplies } (older ones were just the spots).
    return { res, spots: Array.isArray(file) ? file : file.spots, supplies: file.supplies ?? null };
  } catch (e) { return { err: String(e?.message ?? e) }; }
}, tile);
const otherTile = await page.evaluate(async () => (await import("/src/lib/cryptids.ts")).huntTile(44.5 + Math.random() * 0.5, -88.0 - Math.random()));
const asks0 = overpassAsks;
const mapped = await askArea(otherTile);
check("a new area: the server asks Overpass once and returns a link to the file on R2", overpassAsks === asks0 + 1 && /hunt%2Ftiles\d*|hunt\/tiles\d*\//.test(mapped.res?.links?.[otherTile] ?? "") && mapped.spots?.length === 2, mapped);
check("spots near a school are left out", mapped.spots && !mapped.spots.some((p) => p[2] === "School Trail") && mapped.spots.some((p) => p[1] === "high") && mapped.spots.some((p) => p[1] === "park"), mapped.spots);
const r2 = await (await fetch("http://127.0.0.1:8098/__ctl")).json();
check("the area's file is on R2", r2.keys.some((k) => new RegExp(`^hunt/tiles\\d*/10/${otherTile}\\.json$`).test(k.key)), r2.keys.map((k) => k.key));
const nextTime = await askArea(otherTile);
check("next time: the same link, no new lookup", overpassAsks === asks0 + 1 && nextTime.spots?.length === 2, nextTime.res);
// Overpass failing: the reason comes back, and the next ask tries again right away.
const failTile = await page.evaluate(async () => (await import("/src/lib/cryptids.ts")).huntTile(40.1 + Math.random(), -100.2 - Math.random()));
failOsm = true;
const failed = await askArea(failTile);
check("a failed lookup says what the server said", failed.res?.links?.[failTile] === null && /127\.0\.0\.1:8099: 429 Too Many Requests/.test(failed.res?.why?.[failTile] ?? ""), failed);
failOsm = false;
const retry = await askArea(failTile);
check("and the next ask looks it up right away", retry.spots?.length === 2, retry);
// A file gone from R2: the phone says so and the area is looked up again.
await fetch(`http://127.0.0.1:8098/__ctl?drop=hunt/tiles3/10/${otherTile}.json`).catch(() => {});
const goneAsks = overpassAsks;
const gone = await page.evaluate(async (tile) => (await import("/src/lib/hunt.ts")).huntSpots({ data: { tiles: [tile], missing: [tile] } }), otherTile);
const back = gone.links[otherTile] ? await page.evaluate(async (u) => ((f) => (Array.isArray(f) ? f : f.spots).length)(await (await fetch(u)).json()), gone.links[otherTile]) : null;
check("a missing file is looked up again and saved", overpassAsks === goneAsks + 1 && back === 2, { gone, back });
// A slow lookup: the answer comes back in about 8 seconds, and the spots are there on a later ask.
const slowTile = await page.evaluate(async () => (await import("/src/lib/cryptids.ts")).huntTile(38.6 + Math.random(), -107.9 - Math.random()));
slowOsm = 14_000;
const t0 = Date.now();
const first = await askArea(slowTile);
const took = Date.now() - t0;
check("a slow lookup answers within about 8 seconds, still looking", took < 10_000 && first.res?.links?.[slowTile] === null && /Looking up/.test(first.res?.why?.[slowTile] ?? ""), { took, first });
const mid = await askArea(slowTile);
check("asking again meanwhile doesn't start a second lookup", mid.res?.links?.[slowTile] === null && /Looking up/.test(mid.res?.why?.[slowTile] ?? ""), mid);
await page.waitForTimeout(8_000);
slowOsm = 0;
const later = await askArea(slowTile);
check("once it's done, the spots are on R2", later.spots?.length === 2, later);
// In the app: a fresh area gets mapped by this phone as you hunt.
const fresh = { latitude: 41.2 + Math.random() * 0.3, longitude: -96.1 - Math.random() * 0.3 };
await ctx.setGeolocation({ ...fresh, accuracy: 8 });
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click();
await page.waitForTimeout(9000);
const freshTile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [fresh.latitude, fresh.longitude]);
const r2c = await (await fetch("http://127.0.0.1:8098/__ctl")).json();
const huntText = await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText();
check("the hunt maps a new area from the phone and keeps it on R2", r2c.keys.some((k) => new RegExp(`^hunt/tiles\\d*/10/${freshTile}\\.json$`).test(k.key)) && !/Couldn't|Mapping/.test(huntText), { huntText, keys: r2c.keys.filter((k) => k.key.startsWith("hunt/")).map((k) => k.key) });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close(); osm.close();
process.exit(fails ? 1 : 0);
