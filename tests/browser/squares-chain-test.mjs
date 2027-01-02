// City squares, Chain race: chains from the start edge to the goal, captures, cuts and coming back, and a winner.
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
const F = "/src/lib/friends.ts", BK = "/src/lib/boards.ts", SQ = "/src/lib/city-squares.ts";
await B.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const bId = (await A.call(F, "listFriends")).ok[0].id;
// Columbus at Big squares, a chain race from the same edge (cards off: no card gets in the way).
const plan = await A.page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const c = await import("/src/lib/square-chain.ts");
  const { loadTowns } = await import("/src/lib/towns-overlay.ts");
  const town = (await loadTowns()).features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH");
  const grid = g.gridFor(town.geometry, 16);
  const side = c.sideFor(grid, "far", 0), starts = [...c.startSquares(grid, side)], goal = c.goalSquare(grid, "far");
  // The shortest way from the start edge to the goal (corners count), for Ann to drive.
  const prev = new Map(); const queue = [...starts]; for (const s of starts) prev.set(s, -1);
  while (queue.length) { const n = queue.shift(); if (n === goal) break; for (const m of c.around(grid, n)) if (!prev.has(m)) { prev.set(m, n); queue.push(m); } }
  const path = []; for (let n = goal; n !== -1; n = prev.get(n)) path.unshift(n);
  const safe = c.safeSquares(grid, side);
  const center = (n) => g.squareCenter(grid, n);
  // Bea's own start square: another one on the edge, away from Ann's path.
  const beaStart = starts.find((s) => !path.slice(0, 3).some((p) => c.around(grid, p).includes(s) || p === s));
  return { side, goal, path, beaStart, firstUnsafe: path.findIndex((n) => !safe.has(n)), centers: Object.fromEntries([...path, beaStart].map((n) => [n, center(n)])), game: { geoid: town.properties.geoid, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) }, pack: null };
});
console.log(`    the way across: ${plan.path.length} squares, start edge ${plan.side}`);
const board = (await A.call(BK, "createBoard", { kind: "squares" })).ok;
const setup = await A.call(SQ, "setupSquares", { id: board.id, city: "Columbus", state: "OH", zoom: 16, mode: "chain", layout: "far", travel: "car", cards: false, ...plan.game });
check("a chain race starts", setup.ok?.total > 20, setup);
await A.call(BK, "sendBoardTo", { id: board.id, thread: { kind: "friend", id: bId }, role: "check" });
const pack = (list) => A.page.evaluate(async (list) => (await import("/src/lib/city-grid.ts")).packSquares(list), list);
const send = async (P, list) => (await P.call(SQ, "addSquares", { id: board.id, squares: await pack(list), at: Date.now(), last: Date.now() })).ok;
const st = async (P) => (await P.call(SQ, "squaresState", { id: board.id })).ok;
const unpack = (s) => A.page.evaluate(async (s) => (await import("/src/lib/city-grid.ts")).unpackSquares(s), s);

let s = await st(A);
check("both start on the same edge; the goal's on the far side", s.chain?.sides[s.me] === plan.side && s.chain.goal === plan.goal && s.chain.layout === "far", s.chain);
const P = plan.path, half = Math.floor(P.length / 2);
let r = await send(A, [P[3], P[4]]);
check("squares off your chain don't fill", r?.added === 0, r);
r = await send(A, P.slice(0, half));
check(`a drive in from the start edge fills ${half} squares`, r?.added === half, r);
s = await st(A);
check("…all joined up, and the steps to the goal count down", (await unpack(s.chain.connected[s.me])).length === half && s.chain.steps[s.me] === P.length - half, s.chain.steps);
r = await send(B, [plan.beaStart]);
check("Bea starts her own chain", r?.added === 1, r);

// Skips: only right next to your own chain.
let e = await B.call(SQ, "skipSquare", { id: board.id, square: P[half + 3] });
check("Bea can't skip a square nowhere near her chain", /next to your chain/.test(e.err ?? ""), e);
e = await A.call(SQ, "skipSquare", { id: board.id, square: plan.goal });
check("nor anyone skip the goal", /goal|next to your chain/.test(e.err ?? ""), e);
// Bea parks in one of Ann's squares (past her safe first two) and takes it.
const target = P[Math.max(plan.firstUnsafe, 2)];
const [tlat, tlon] = plan.centers[target];
e = await B.call(SQ, "startCapture", { id: board.id, square: P[0], lat: plan.centers[P[0]][0], lon: plan.centers[P[0]][1] });
check("Ann's start edge is safe", /safe/.test(e.err ?? ""), e);
e = await B.call(SQ, "startCapture", { id: board.id, square: target, lat: plan.centers[P[0]][0], lon: plan.centers[P[0]][1] });
check("you have to be in the square", /not in that square/.test(e.err ?? ""), e);
r = (await B.call(SQ, "startCapture", { id: board.id, square: target, lat: tlat, lon: tlon })).ok;
check("Bea starts taking it: two minutes", r?.needs === 120000, r);
s = await st(A);
check("Ann can see someone's parked in hers", s.chain.capturing[Object.keys(s.chain.capturing)[0]]?.square === target, s.chain.capturing);
// Ann's phone, as it would look: the board drawn on its own.
const drawBoard = (P2, role) => P2.page.evaluate(async ([id, role]) => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const { SquaresBoard } = await import("/src/components/city-squares.tsx");
  document.getElementById("sq")?.remove();
  const el = document.createElement("div"); el.id = "sq"; el.style.cssText = "position:fixed;inset:0;z-index:9999;overflow:auto;background:var(--color-bg)";
  document.body.append(el);
  createRoot(el).render(React.createElement(SquaresBoard, { api: { board: { id, role, kind: "squares" } } }));
  await new Promise((res) => setTimeout(res, 3500));
  return el.innerText;
}, [board.id, role]);
let seen = await drawBoard(A, "owner");
check("Ann's board: steps to go, the race, and the warning", /\d+ to go/.test(seen) && /The race/i.test(seen) && /parked in one of your squares/.test(seen), seen.slice(0, 600));
r = (await B.call(SQ, "finishCapture", { id: board.id, square: target, lat: tlat, lon: tlon })).ok;
check("not yet: there's time left", r?.done === false && r.left > 100000, r);
// Bea's board, parked there: the countdown.
await B.page.evaluate(async ([lat, lon]) => (await import("/src/lib/squares-tracker.ts")).feedSquares([{ lat, lon, t: Date.now() }]), [tlat, tlon]);
seen = await drawBoard(B, "check");
check("Bea's board counts down the capture", /Taking ann's square: 1:\d\d left/.test(seen) && /Call it off/.test(seen), seen.slice(0, 500));
await B.page.screenshot({ path: "tests/browser/.run/chain-capture.png" });
await B.page.evaluate(() => document.getElementById("sq")?.remove());
await B.call(SQ, "devBackdateCapture", { id: board.id, ago: 121000 });
r = (await B.call(SQ, "finishCapture", { id: board.id, square: target, lat: tlat, lon: tlon })).ok;
check("two minutes parked: it's Bea's", r?.done === true && r.square === target, r);
s = await st(A);
const cut = await unpack(s.chain.cut[s.me]);
const ti = P.indexOf(target);
check("Ann's chain is cut there: the squares past it are cut off (still hers)", cut.length === half - ti - 1 && cut.every((n) => P.slice(ti + 1, half).includes(n)), { cut, ti, half });
r = await send(A, P.slice(half, half + 2));
check("…and she can't build on from the cut-off part", r?.added === 0, r);

// Ann takes it back: a minute, and her squares come back.
const [alat, alon] = plan.centers[target];
r = (await A.call(SQ, "startCapture", { id: board.id, square: target, lat: alat, lon: alon })).ok;
check("taking back her own: one minute", r?.needs === 60000, r);
await A.call(SQ, "devBackdateCapture", { id: board.id, ago: 61000 });
r = (await A.call(SQ, "finishCapture", { id: board.id, square: target, lat: alat, lon: alon })).ok;
check("…it's hers again", r?.done === true, r);
s = await st(A);
check("…and the cut-off squares are back", !(await unpack(s.chain.cut[s.me])).length && (await unpack(s.chain.connected[s.me])).length === half, s.chain.cut);
e = await B.call(SQ, "startCapture", { id: board.id, square: target, lat: tlat, lon: tlon });
check("one just taken back is safe for a while", /safe/.test(e.err ?? ""), e);

// The rest of the way: Ann wins.
r = await send(A, P.slice(half));
check("the rest of the way fills", r?.added === P.length - half, r);
s = await st(A);
check("Ann's chain reaches the goal: she wins", s.chain.winner?.id === s.me && s.chain.steps[s.me] === 0, s.chain.winner);
r = await send(B, [plan.beaStart]);
check("it's over: nothing more fills", r?.added === 0 && r.over === true, r);
seen = await drawBoard(B, "check");
check("Bea's board: ann wins", /ann wins/.test(seen), seen.slice(0, 300));
await B.page.screenshot({ path: "tests/browser/.run/chain-won.png" });
// The start edge goes to whoever opens it first, nearest them: a new race opened from the east side
// (after it was first opened from nowhere) starts east, with the goal on the west edge.
const board2 = (await A.call(BK, "createBoard", { kind: "squares" })).ok;
await A.call(SQ, "setupSquares", { id: board2.id, city: "Columbus", state: "OH", zoom: 16, mode: "chain", layout: "far", travel: "car", cards: false, ...plan.game });
const other = { west: "east", east: "west", north: "south", south: "north" }[plan.side];
const east = await A.page.evaluate(async ([game, other]) => {
  const g = await import("/src/lib/city-grid.ts"); const c = await import("/src/lib/square-chain.ts");
  const grid = { ...game, zoom: 16, mask: g.maskFromText(game.mask), count: 0 };
  const starts = [...c.startSquares(grid, other)];
  return { at: g.squareCenter(grid, starts[0]), goal: c.goalSquare(grid, "far", other), usual: c.goalSquare(grid, "far") };
}, [plan.game, other]);
let s2 = (await A.call(SQ, "squaresState", { id: board2.id })).ok;
check(`opened from nowhere: ${plan.side} for now`, s2.chain?.sides[s2.me] === plan.side, s2.chain?.sides);
s2 = (await A.call(SQ, "squaresState", { id: board2.id, lat: east.at[0], lon: east.at[1] })).ok;
check(`opened from the ${other} side: everyone starts ${other}, the goal's on the ${plan.side} edge`, s2.chain?.sides[s2.me] === other && s2.chain.goal === east.goal && east.goal !== east.usual, { sides: s2.chain?.sides, goal: s2.chain?.goal, want: east.goal });
s2 = (await A.call(SQ, "squaresState", { id: board2.id, lat: plan.centers[plan.path[0]][0], lon: plan.centers[plan.path[0]][1] })).ok;
check("…and it stays put once settled", s2.chain?.sides[s2.me] === other, s2.chain?.sides);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) process.exitCode = 1; else console.log("ALL PASS");
