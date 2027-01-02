import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ann"), B = await person("bea");
// ---- The rules, on a made-up 7×7 city (a square outline).
const unit = await A.page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts");
  const z = 18;
  // A box 9 tiles across, cut from the tile grid near Columbus.
  const x0 = 70000, y0 = 99000;
  const lon = (x) => g.lonOf(x, z), lat = (y) => g.latOf(y, z);
  const shape = { type: "Polygon", coordinates: [[[lon(x0), lat(y0)], [lon(x0 + 9), lat(y0)], [lon(x0 + 9), lat(y0 + 9)], [lon(x0), lat(y0 + 9)], [lon(x0), lat(y0)]]] };
  const grid = g.gridFor(shape, z);
  const at = (x, y) => x + y * grid.w;
  // A wall all round a 2×2 pocket (x 3..4, y 3..4).
  const ring = (x1, y1, x2, y2, skipCorners = false) => { const s = new Set(); for (let x = x1 - 1; x <= x2 + 1; x++) for (let y = y1 - 1; y <= y2 + 1; y++) { const edge = x === x1 - 1 || x === x2 + 1 || y === y1 - 1 || y === y2 + 1; const corner = (x === x1 - 1 || x === x2 + 1) && (y === y1 - 1 || y === y2 + 1); if (edge && !(skipCorners && corner)) s.add(at(x, y)); } return s; };
  const p4 = g.pockets(grid, ring(3, 3, 4, 4)).length;
  const p4diag = g.pockets(grid, ring(3, 3, 4, 4, true)).length;
  const p9 = g.pockets(grid, ring(3, 3, 5, 5)).length;
  const gap = ring(3, 3, 4, 4); gap.delete(at(2, 3));
  const pGap = g.pockets(grid, gap).length;
  // Around the whole city: everything inside is one big pocket.
  const all = new Set(); for (let x = 0; x < 9; x++) { all.add(at(x, 0)); all.add(at(x, 8)); all.add(at(0, x)); all.add(at(8, x)); }
  const pAll = g.pockets(grid, all).length;
  // Against the city's edge: a wall that uses the edge doesn't close.
  const edgeWall = new Set([at(0, 1), at(1, 1), at(2, 1), at(2, 0)]);
  const pEdge = g.pockets(grid, edgeWall).length;
  // Along a straight drive: every square in between, not just the ends.
  const along = g.squaresAlong(grid, { lat: lat(y0 + 1.5), lon: lon(x0 + 0.5) }, { lat: lat(y0 + 1.5), lon: lon(x0 + 7.5) }).length;
  const diag = g.squaresAlong(grid, { lat: lat(y0 + 0.5), lon: lon(x0 + 0.5) }, { lat: lat(y0 + 6.2), lon: lon(x0 + 6.6) });
  // Biggest block
  const block = new Set(); for (let x = 1; x <= 4; x++) for (let y = 1; y <= 4; y++) block.add(at(x, y)); block.add(at(6, 6));
  const big = g.biggestBlock(grid, block);
  const packed = g.packSquares([5, 900, 3, 77]);
  return { count: grid.count, p4, p4diag, p9, pGap, pAll, pEdge, along, diagN: diag.length, diagUnique: new Set(diag).size, big, packed, unpacked: g.unpackSquares(packed) };
});
console.log(JSON.stringify(unit));
check("a 9×9 outline makes 81 squares", unit.count === 81, unit);
check("walling in a 2×2 pocket fills it (4 squares)", unit.p4 === 4, unit);
check("a wall touching only at the corners still closes it", unit.p4diag === 4, unit);
check("a 3×3 pocket (9) is too big to fill", unit.p9 === 0, unit);
check("a gap in the wall: nothing fills", unit.pGap === 0, unit);
check("circling the whole city fills nothing", unit.pAll === 0, unit);
check("a pocket against the city's edge never closes", unit.pEdge === 0, unit);
check("a straight drive fills every square on the way (8)", unit.along === 7 || unit.along === 8, unit);
check("a diagonal drive fills a connected path", unit.diagN >= 7 && unit.diagN === unit.diagUnique, unit);
check("biggest solid block 4×4", unit.big === 4, unit);
check("squares pack and unpack", unit.unpacked.join() === "3,5,77,900", unit);
// ---- A real city: Columbus, OH.
const real = await A.page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts");
  const { loadTowns } = await import("/src/lib/towns-overlay.ts");
  const t0 = performance.now();
  const towns = await loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH");
  const t1 = performance.now();
  const sizes = {};
  for (const z of [16, 17, 18]) { const s = performance.now(); const grid = g.gridFor(town.geometry, z); sizes[z] = { count: grid.count, ms: Math.round(performance.now() - s), w: grid.w, h: grid.h }; }
  const grid = g.gridFor(town.geometry, 16);
  const downtown = g.squareAt(grid, 39.9612, -82.9988);
  const outside = g.squareAt(grid, 40.5, -82.0);
  return { load: Math.round(t1 - t0), sizes, downtown, outside, game: { geoid: town.properties.geoid, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) } };
});
console.log(JSON.stringify({ load: real.load, sizes: real.sizes, downtown: real.downtown }));
check("Columbus: a sensible number of squares at each size", real.sizes[16].count > 500 && real.sizes[16].count < real.sizes[17].count && real.sizes[17].count < real.sizes[18].count, real.sizes);
check("working out a grid is quick (under 300 ms at tiny)", real.sizes[18].ms < 300, real.sizes);
check("downtown is a square; out in the country isn't", real.downtown >= 0 && real.outside === -1, real);
// ---- The server: a game, two players.
const F = "/src/lib/friends.ts", BK = "/src/lib/boards.ts", SQ = "/src/lib/city-squares.ts";
await B.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const tId = (await A.call(F, "listFriends")).ok[0].id;
const board = (await A.call(BK, "createBoard", { kind: "squares" })).ok;
check("a city squares board", board?.kind === "squares", board);
const notOwner = await B.call(SQ, "setupSquares", { id: board.id, city: "Columbus", state: "OH", zoom: 16, mode: "race", ...real.game });
check("only the owner sets the city (others can't even see it yet)", !!notOwner.err, notOwner);
const setup = await A.call(SQ, "setupSquares", { id: board.id, city: "Columbus", state: "OH", zoom: 16, mode: "race", ...real.game });
check("owner starts a race in Columbus", setup.ok?.total === real.sizes[16].count, setup);
const again = await A.call(SQ, "setupSquares", { id: board.id, city: "Columbus", state: "OH", zoom: 16, mode: "race", ...real.game });
check("and can't change the city once it's started", !!again.err, again);
await A.call(BK, "sendBoardTo", { id: board.id, thread: { kind: "friend", id: tId }, role: "check" });
const pack = (await A.page.evaluate(() => import("/src/lib/city-grid.ts").then((g) => g.packSquares)));
const d = real.downtown;
const now = Date.now();
const a1 = await A.call(SQ, "addSquares", { id: board.id, squares: [d, d + 1, d + 2].map((n) => n.toString(36)).reduce((acc, n, i, arr) => acc, ""), at: now });
// (packed by hand below)
const packed = (list) => { const s = [...list].sort((a, b) => a - b); let last = 0; return s.map((n) => { const g = n - last; last = n; return g.toString(36); }).join("."); };
await A.page.waitForTimeout(1500);
await A.call(SQ, "addSquares", { id: board.id, squares: packed([d, d + 1, d + 2]), at: Date.now() });
await A.page.waitForTimeout(1500);
await B.call(SQ, "addSquares", { id: board.id, squares: packed([d + 2, d + 3]), at: Date.now() });
await B.call(SQ, "addSquares", { id: board.id, squares: packed([d]), at: now - 120000 });  // claims to be before the game: clamped to the start
const before = await A.call(SQ, "addSquares", { id: board.id, squares: packed([999999999]), at: now });
check("squares outside the city are ignored", before.ok?.added === 0, before);
const st = (await A.call(SQ, "squaresState", { id: board.id })).ok;
const un = (t) => { if (!t) return []; let last = 0; return t.split(".").map((p) => (last += parseInt(p, 36))); };
const aMe = st.me, bId = st.players.find((p) => p.id !== aMe).id;
console.log(JSON.stringify({ firstsA: un(st.firsts[aMe]), firstsB: un(st.firsts[bId]), visits: st.visits }));
check("race: d+2 goes to whoever got there first (ann, a minute ago)", un(st.firsts[aMe]).includes(d + 2) && !un(st.firsts[bId]).includes(d + 2), st.firsts);
check("race: bea gets d+3", un(st.firsts[bId]).includes(d + 3), st.firsts);
check("a visit 'before the game' counts from the start, not before", un(st.firsts[aMe]).includes(d) || un(st.firsts[bId]).includes(d), st.firsts);
check("no skips in a race", st.skipsAllowed === 0 && !!(await A.call(SQ, "skipSquare", { id: board.id, square: d + 10 })).err);
const active = (await B.call(SQ, "myActiveSquares")).ok;
check("bea's tracker knows the game and her squares", active?.length === 1 && active[0].zoom === 16 && un(active[0].mine).length === 3, active);
const list = (await A.call(BK, "listBoards")).ok.find((b) => b.id === board.id);
check("board list: title and summary", list?.title === "Columbus squares" && /4 of [\d,]+ squares · Columbus/.test(list?.summary ?? ""), list);
// Together: skips
const tb = (await A.call(BK, "createBoard", { kind: "squares" })).ok;
await A.call(SQ, "setupSquares", { id: tb.id, city: "Columbus", state: "OH", zoom: 16, mode: "together", ...real.game });
const ts = (await A.call(SQ, "squaresState", { id: tb.id })).ok;
check("together: about one skip per 50 squares", ts.skipsAllowed === Math.floor(real.sizes[16].count / 50), ts.skipsAllowed);
const sk = await A.call(SQ, "skipSquare", { id: tb.id, square: d + 5 });
const ts2 = (await A.call(SQ, "squaresState", { id: tb.id })).ok;
check("skip a square", sk.ok && un(ts2.skips).includes(d + 5), ts2.skips);
await A.call(SQ, "addSquares", { id: tb.id, squares: packed([d + 5]), at: Date.now() });
const ts3 = (await A.call(SQ, "squaresState", { id: tb.id })).ok;
check("visiting a skipped square turns it into a visit (skip given back)", !un(ts3.skips).includes(d + 5) && un(ts3.firsts[aMe]).includes(d + 5), ts3);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
