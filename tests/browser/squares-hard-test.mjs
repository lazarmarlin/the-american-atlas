import http from "node:http";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
// A stand-in Overpass: a few places around downtown Columbus, one outside the city, a bridge in two segments.
let asked = 0;
const overpass = http.createServer((req, res) => { asked++; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ elements: [
  { type: "node", id: 1, lat: 39.9612, lon: -82.9988, tags: { amenity: "library", name: "Main Library" } },
  { type: "way", id: 2, center: { lat: 39.9702, lon: -83.0102 }, tags: { man_made: "water_tower" } },
  { type: "node", id: 3, lat: 39.955, lon: -82.99, tags: { amenity: "place_of_worship", name: "St. Joseph Cathedral" } },
  { type: "node", id: 4, lat: 39.98, lon: -83.02, tags: { railway: "level_crossing" } },
  { type: "way", id: 5, center: { lat: 39.9615, lon: -83.0055 }, tags: { bridge: "yes", highway: "secondary", name: "Broad St" } },
  { type: "way", id: 6, center: { lat: 39.9616, lon: -83.0056 }, tags: { bridge: "yes", highway: "secondary", name: "Broad St" } },
  { type: "node", id: 7, lat: 41.5, lon: -81.7, tags: { amenity: "library", name: "Far away library" } },
] })); }).listen(8099);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `hard-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(2500); await page.getByRole("button", { name: "Skip" }).click().catch(() => {});

// 1. The pieces on their own.
const unit = await page.evaluate(async () => {
  const sun = await import("/src/lib/sun.ts"); const g = await import("/src/lib/city-grid.ts");
  const t = sun.sunTimes(39.96, -83, new Date(Date.UTC(2026, 10, 28, 12)));
  const set = new Date(t.set).toISOString().slice(11, 16), rise = new Date(t.rise).toISOString().slice(11, 16);
  const dark = sun.isDark(39.96, -83, Date.UTC(2026, 10, 29, 3)), day = sun.isDark(39.96, -83, Date.UTC(2026, 10, 28, 17)), soon = sun.isDark(39.96, -83, Date.UTC(2026, 10, 28, 20, 30), 2 * 3600000);
  // A 10 × 10 grid, every square in.
  const mask = new Uint8Array(13).fill(255); const grid = { zoom: 17, x0: 0, y0: 0, w: 10, h: 10, mask, count: 100 };
  return {
    set, rise, dark, day, soon,
    corners: g.cornerSquares(grid), middle: g.middleSquare(grid), edge: g.edgeSquares(grid).length,
    touch: g.touching(grid, new Set([0]), [1, 2, 55, 3]), firstFree: g.touching(grid, new Set(), [44, 45, 99]),
    run: g.straightRun(grid, [20, 21, 22, 23, 24]), bent: g.straightRun(grid, [20, 21, 31, 32, 33]),
    holes: g.holeSquares(grid, new Set([10, 1, 12]), new Set([10, 1, 12])), patch: g.biggestPatch(grid, new Set([0, 1, 2, 50, 51])),
    todayA: g.todaysSquares(grid, "b:2026-11-28", new Set()), todayB: g.todaysSquares(grid, "b:2026-11-28", new Set()), todayC: g.todaysSquares(grid, "b:2026-11-29", new Set()),
  };
});
console.log("  unit:", JSON.stringify(unit));
check("sunset in Columbus on Nov 28 about 5:05 pm (22:0x UTC), sunrise about 7:35 am", /^22:0/.test(unit.set) && /^12:3/.test(unit.rise), unit);
check("dark at 10 pm, not at noon, 'soon' an hour and a half before sunset", unit.dark && !unit.day && unit.soon, unit);
check("corners NE NW SE SW, middle, 36 squares on the outline", JSON.stringify(unit.corners) === "[9,0,99,90]" && [44, 45, 54, 55].includes(unit.middle) && unit.edge === 36, unit);
check("touching: a connected run counts, a far one doesn't; the very first square is free", JSON.stringify(unit.touch) === "[1,2,3]" && JSON.stringify(unit.firstFree) === "[44,45]", unit);
check("straight run yes, bent run no", unit.run && !unit.bent, unit);
check("a hole with yours on three sides", JSON.stringify(unit.holes) === "[11]", unit);
check("biggest connected patch counts squares (3, not 5)", unit.patch === 3, unit);
check("today's squares: 5, the same for everyone that day, different the next", unit.todayA.length === 5 && JSON.stringify(unit.todayA) === JSON.stringify(unit.todayB) && JSON.stringify(unit.todayA) !== JSON.stringify(unit.todayC), unit);

// 2. A Hard game in Columbus.
const game = await page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const Bk = await import("/src/lib/boards.ts"); const S = await import("/src/lib/city-squares.ts");
  const towns = await (await import("/src/lib/towns-overlay.ts")).loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH"); const grid = g.gridFor(town.geometry, 16);
  const b = await Bk.createBoard({ data: { kind: "squares" } });
  await S.setupSquares({ data: { id: b.id, geoid: town.properties.geoid, city: "Columbus", state: "OH", zoom: 16, mode: "together", travel: "car", cards: true, hard: true, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) } });
  const at = (lat, lon) => g.squareAt(grid, lat, lon);
  const home = at(39.9612, -82.9988);
  const nb = g.neighbors(grid, home); const far = at(39.99, -82.95);
  const t = Date.now();
  const first = await S.addSquares({ data: { id: b.id, squares: g.packSquares([home]), at: t, last: t } });
  const farOne = await S.addSquares({ data: { id: b.id, squares: g.packSquares([far]), at: t, last: t } });
  const nextTo = await S.addSquares({ data: { id: b.id, squares: g.packSquares([nb[0]]), at: t, last: t } });
  const st = await S.squaresState({ data: { id: b.id } });
  const spots = await S.loadSpots({ data: { id: b.id } });
  return { id: b.id, home, far, nb, first, farOne, nextTo, st: { hard: st.game.hard, today: st.today, bonus: st.bonus }, spots: spots.spots };
});
check("Hard game: the first square counts", game.first.added === 1, game.first);
check("one that doesn't touch yours doesn't", game.farOne.added === 0, game.farOne);
check("one next to yours does", game.nextTo.added === 1, game.nextTo);
check("five of today's squares", game.st.hard === true && game.st.today.length === 5, game.st);
const kinds = (game.spots ?? []).map((s) => s[1]).sort();
check("everyday places looked up from OpenStreetMap: inside the city only, a bridge in two pieces is one", JSON.stringify(kinds) === '["bridge","church","crossing","library","tower"]' && !game.spots.some((s) => s[2] === "Far away library"), game.spots);
check("named sensibly (a water tower with no name is 'Water tower')", game.spots.some((s) => s[1] === "tower" && s[2] === "Water tower") && game.spots.some((s) => s[2] === "Bridge (Broad St)"), game.spots);
const again = await page.evaluate(async (id) => (await (await import("/src/lib/city-squares.ts")).loadSpots({ data: { id } })).spots.length, game.id);
check("looked up once, then kept with the game", again === 5 && asked === 1, { again, asked });

// 3. Cards: an everyday place (I'm here), and grid cards.
const cards = await page.evaluate(async ({ id, home, far }) => {
  const g = await import("/src/lib/city-grid.ts"); const S = await import("/src/lib/city-squares.ts");
  const st0 = await S.squaresState({ data: { id } }); const G = st0.game; const grid = { zoom: G.zoom, x0: G.x0, y0: G.y0, w: G.w, h: G.h, mask: g.maskFromText(G.mask), count: G.total };
  const out = {};
  const lib = await S.devDealCard({ data: { id, card: "library" } });
  out.libTargets = lib.dealt.targets;
  out.libFar = await S.playCard({ data: { id, place: lib.dealt.targets[0][0], lat: 39.965, lon: -82.99 } });
  // About 200 ft north of the place (the reach is 300 ft: a parking lot counts).
  const [, , tLat, tLon] = lib.dealt.targets[0];
  out.libHere = await S.playCard({ data: { id, place: lib.dealt.targets[0][0], lat: tLat + 200 / 364000, lon: tLon } });
  const corner = await S.devDealCard({ data: { id, card: "corner" } });
  const cs = corner.dealt.grid.squares[0]; const [clat, clon] = g.squareCenter(grid, cs);
  out.cornerGrid = corner.dealt.grid;
  out.cornerWrong = await S.playCard({ data: { id, square: home, lat: 39.9612, lon: -82.9988 } });
  out.cornerRight = await S.playCard({ data: { id, square: cs, lat: clat, lon: clon } });
  const st1 = await S.squaresState({ data: { id } });
  out.cornerCounted = g.unpackSquares(Object.values(st1.firsts).join("")).includes(cs) || Object.values(st1.firsts).some((p) => g.unpackSquares(p).includes(cs));
  // A straight run of five new squares east of home.
  const run = await S.devDealCard({ data: { id, card: "run" } });
  // Five empty squares in a row, out by the far square nobody has.
  const row = []; let n = far; for (let k = 0; k < 5; k++) row.push(n + k);
  const [rlat, rlon] = g.squareCenter(grid, row[4]);
  out.runBent = await S.playCard({ data: { id, square: row[4], run: [row[0], row[1], row[2] + grid.w, row[3], row[4]], lat: rlat, lon: rlon } });
  out.runOk = await S.playCard({ data: { id, square: row[4], run: row, lat: rlat, lon: rlon } });
  out.runSquares = g.unpackSquares(out.runOk.squares ?? "").length;
  const mid = await S.devDealCard({ data: { id, card: "middle" } });
  out.middle = mid.dealt.grid.squares.length === 1 && mid.dealt.grid.squares[0] === g.middleSquare(grid);
  const st2 = await S.squaresState({ data: { id } });
  out.holding = st2.holding[st2.me];
  return out;
}, { id: game.id, home: game.home, far: game.far });
check("everyday-place card: places from the lookup", cards.libTargets.length === 1 && cards.libTargets[0][1] === "Main Library", cards.libTargets);
check("too far: says how far", cards.libFar.done === false && /ft from Main Library/.test(cards.libFar.why), cards.libFar);
check("about 200 ft away (within 300): done", cards.libHere.done === true, cards.libHere);
check("corner card: one corner square", cards.cornerGrid.rule === "corner" && cards.cornerGrid.squares.length === 1, cards.cornerGrid);
check("standing somewhere else doesn't do it", cards.cornerWrong.done === false, cards.cornerWrong);
check("standing in the corner square does, and the square counts", cards.cornerRight.done === true && cards.cornerCounted, cards.cornerRight);
check("a bent run doesn't do the run card", cards.runBent.done === false, cards.runBent);
check("five in a straight line does, and all five count", cards.runOk.done === true && cards.runSquares === 5, cards.runOk);
check("middle card points at the middle square, shown with its square", cards.middle && cards.holding?.grid?.rule === "middle", cards.holding);

// 4. The phone: in a Hard game a square counts only after staying ~20 s; holding a grid card, getting there does it.
const phone = await page.evaluate(async ({ id }) => {
  const g = await import("/src/lib/city-grid.ts"); const S = await import("/src/lib/city-squares.ts"); const T = await import("/src/lib/squares-tracker.ts");
  await S.devDealCard({ data: { id, card: "wild" } });
  const st = await S.squaresState({ data: { id } }); const G = st.game; const grid = { zoom: G.zoom, x0: G.x0, y0: G.y0, w: G.w, h: G.h, mask: g.maskFromText(G.mask), count: G.total };
  await T.refreshSquareGames(true);
  const have = new Set(Object.values(st.firsts).flatMap((p) => g.unpackSquares(p)));
  // An empty square next to one we have.
  let target = null; for (const n of have) { const free = g.neighbors(grid, n).find((m) => !have.has(m)); if (free != null) { target = free; break; } }
  const [lat, lon] = g.squareCenter(grid, target);
  const t0 = Date.now() + 1000;
  const before = T.squaresTrackerState().find((x) => x.id === id);
  T.feedSquares([{ lat, lon, t: t0 }]);
  const passing = T.squaresTrackerState().find((x) => x.id === id).pending;
  T.feedSquares([{ lat: lat + 0.00001, lon, t: t0 + 25000 }]);
  const stayed = T.squaresTrackerState().find((x) => x.id === id).pending;
  await T.flushSquares();
  const st2 = await S.squaresState({ data: { id } });
  const counted = Object.values(st2.firsts).some((p) => g.unpackSquares(p).includes(target));
  // A corner card, done by just getting there with tracking on.
  const c = await S.devDealCard({ data: { id, card: "corner" } });
  await T.refreshSquareGames(true);
  const cs = c.dealt.grid.squares[0]; const [clat, clon] = g.squareCenter(grid, cs);
  T.feedSquares([{ lat: clat, lon: clon, t: Date.now() }]);
  await new Promise((r) => setTimeout(r, 2500));
  const st3 = await S.squaresState({ data: { id } });
  return { passing: passing - before.pending, stayed: stayed - before.pending, counted, cornerDone: !st3.holding[st3.me] };
}, { id: game.id });
check("Hard: passing through a square doesn't count it", phone.passing === 0, phone);
check("staying 20+ seconds does", phone.stayed === 1 && phone.counted, phone);
check("holding a corner card: tracking into the corner square does it", phone.cornerDone, phone);

// 5. The game map.
await page.evaluate(async (id) => (await import("/src/lib/squares-map.ts")).setSquaresOnMap(id), game.id);
await page.reload(); await page.waitForTimeout(6000);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click(); await page.waitForTimeout(1500);
check("a Game button when a game's on the map", (await page.getByRole("button", { name: "Game map" }).count()) === 1);
await page.getByRole("button", { name: "Game map" }).click(); await page.waitForTimeout(4000);
const layers = await page.evaluate(() => { const m = window.__atlasMap; const v = (id) => m.getLayer(id) ? m.getLayoutProperty(id, "visibility") ?? "visible" : "missing"; return { fill: v("game-fill"), today: v("game-today"), spots: v("game-spots"), dim: v("game-dim"), places: v("place-dots"), counties: v("county-fill"), zoom: +m.getZoom().toFixed(1), spotCount: m.getSource("game-spots")?.serialize().data.features?.length ?? 0 }; });
check("game map: its own layers on, the atlas's off", layers.fill === "visible" && layers.today === "visible" && layers.spots === "visible" && layers.dim === "visible" && layers.places === "none" && layers.counties === "none", layers);
const center = await page.evaluate(() => window.__atlasMap.getCenter());
check("flew over to Columbus", layers.zoom >= 8.5 && Math.abs(center.lat - 39.98) < 0.2 && Math.abs(center.lng + 82.99) < 0.25, { layers, center });
check("the everyday places are on it", layers.spotCount === 5, layers);
check("the card at the top: Columbus squares, hard", (await page.getByRole("button", { name: "Open the game" }).count()) === 1 && (await page.getByText(/Columbus squares · hard/i).count()) === 1);
await page.screenshot({ path: "tests/browser/.run/fun/game-map.png" });
// A square filling lights up.
const lit = await page.evaluate(async (id) => {
  const g = await import("/src/lib/city-grid.ts"); const S = await import("/src/lib/city-squares.ts"); const M = await import("/src/lib/squares-map.ts");
  await S.devDealCard({ data: { id, card: "wild" } });
  const st = await S.squaresState({ data: { id } }); const G = st.game; const grid = { zoom: G.zoom, x0: G.x0, y0: G.y0, w: G.w, h: G.h, mask: g.maskFromText(G.mask), count: G.total };
  const have = new Set(Object.values(st.firsts).flatMap((p) => g.unpackSquares(p)));
  let target = null; for (const n of have) { const free = g.neighbors(grid, n).find((m) => !have.has(m)); if (free != null) { target = free; break; } }
  const t = Date.now(); await S.addSquares({ data: { id, squares: g.packSquares([target]), at: t, last: t } });
  M.squaresChanged();
  for (let k = 0; k < 30; k++) { if (window.__atlasMap.getFeatureState({ source: "city-squares", id: target }).fresh === true) return true; await new Promise((r) => setTimeout(r, 100)); }
  return false;
}, game.id);
check("a square that just filled lights up", lit);
await page.getByRole("button", { name: "Back to the atlas map" }).click(); await page.waitForTimeout(800);
const back = await page.evaluate(() => ({ fill: window.__atlasMap.getLayoutProperty("game-fill", "visibility"), places: window.__atlasMap.getLayoutProperty("place-dots", "visibility"), icons: window.__atlasMap.getLayoutProperty("place-icons", "visibility") }));
// The places come back the way the map shows them at this zoom (dots or icons), not forced on.
check("back to the atlas map", back.fill === "none" && (back.places === "visible" || back.icons === "visible"), back);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close(); overpass.close();
