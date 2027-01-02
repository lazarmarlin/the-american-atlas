// City squares Legs: always an X to head for (solo and with a friend), and the after-a-card hint in a classic game.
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
const real = await A.page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts");
  const { loadTowns } = await import("/src/lib/towns-overlay.ts");
  const town = (await loadTowns()).features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH");
  const grid = g.gridFor(town.geometry, 16);
  return { geoid: town.properties.geoid, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) };
});
const DOWNTOWN = { lat: 39.9612, lon: -82.9988 };
const helpers = (P) => ({
  pack: (list) => P.page.evaluate(async (list) => (await import("/src/lib/city-grid.ts")).packSquares(list), list),
  unpack: (s) => P.page.evaluate(async (s) => (await import("/src/lib/city-grid.ts")).unpackSquares(s), s),
  // Miles between two squares, and a square's middle.
  grid: (fn, ...args) => P.page.evaluate(async ([real, fn, args]) => {
    const g = await import("/src/lib/city-grid.ts");
    const grid = { zoom: 16, x0: real.x0, y0: real.y0, w: real.w, h: real.h, mask: g.maskFromText(real.mask), count: 0 };
    if (fn === "at") return g.squareAt(grid, args[0], args[1]);
    if (fn === "center") return g.squareCenter(grid, args[0]);
    if (fn === "miles") { const [a, b] = args.map((n) => g.squareCenter(grid, n)); return Math.hypot((a[0] - b[0]) * 69, (a[1] - b[1]) * 69 * Math.cos((a[0] * Math.PI) / 180)); }
    if (fn === "near") { const out = []; const x = args[0] % grid.w, y = Math.floor(args[0] / grid.w); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const n = x + dx + (y + dy) * grid.w; if (g.inGrid(grid, n) && n !== args[0]) out.push(n); } return out; }
  }, [real, fn, args]),
});
const HA = helpers(A);
const board = (await A.call(BK, "createBoard", { kind: "squares" })).ok;
const setup = await A.call(SQ, "setupSquares", { id: board.id, city: "Columbus", state: "OH", zoom: 16, mode: "together", travel: "car", cards: false, legs: true, ...real });
check("a game with legs starts", setup.ok?.total > 100, setup);
let s = (await A.call(SQ, "squaresState", { id: board.id, ...DOWNTOWN })).ok;
const here = await HA.grid("at", DOWNTOWN.lat, DOWNTOWN.lon);
const x1 = s.legs?.mine?.target;
check("straight away there's somewhere to head: leg 1", s.game.legs === true && s.legs?.mine?.n === 1 && Number.isInteger(x1), s.legs);
const m1 = await HA.grid("miles", here, x1);
check(`…from where you are, a mile or two off (${m1.toFixed(2)} mi)`, m1 >= 0.7 && m1 <= 2.2, m1);
const again = (await A.call(SQ, "squaresState", { id: board.id })).ok;
check("the same X until you get there", again.legs.mine.target === x1 && again.legs.mine.n === 1, again.legs);
const send = async (P, list) => (await P.call(SQ, "addSquares", { id: board.id, squares: await HA.pack(list), at: Date.now(), last: Date.now() })).ok;
let r = await send(A, [here]);
check("squares on the way: no leg done yet", r?.added === 1 && !r.leg, r);
r = await send(A, [x1]);
const around = await HA.grid("near", x1);
const bonus = await HA.unpack(r?.leg?.bonus ?? "");
check("at the X: leg 1 done, up to three squares around it are yours", r?.leg?.done === 1 && bonus.length === 3 && bonus.every((n) => around.includes(n)), r?.leg);
check("…and leg 2 is dealt from there", r.leg.next?.n === 2 && (await HA.grid("miles", x1, r.leg.next.target)) >= 0.7, r.leg.next);
s = (await A.call(SQ, "squaresState", { id: board.id })).ok;
check("one leg done; leg 2 is yours now", s.legs.done[s.me] === 1 && s.legs.mine.n === 2, s.legs);
// A friend in Together: her own X, away from yours. If she gets to yours first, you get a new one.
await A.call(BK, "sendBoardTo", { id: board.id, thread: { kind: "friend", id: bId }, role: "check" });
const sb = (await B.call(SQ, "squaresState", { id: board.id, ...DOWNTOWN })).ok;
check("Bea gets her own leg, at least ¾ mile from Ann's", sb.legs?.mine?.n === 1 && (await HA.grid("miles", sb.legs.mine.target, s.legs.mine.target)) >= 0.7, sb.legs);
check("…and sees Ann's X", sb.legs.others[s.me] === s.legs.mine.target, sb.legs.others);
await send(B, [s.legs.mine.target]);
const s2 = (await A.call(SQ, "squaresState", { id: board.id })).ok;
check("Bea got to Ann's X first: Ann has a new one (leg 3), no reward", s2.legs.mine.n === 3 && s2.legs.mine.target !== s.legs.mine.target && s2.legs.done[s2.me] === 1, s2.legs);
check("…from where she is, not from the X Bea took", (await HA.grid("miles", x1, s2.legs.mine.target)) <= 2.6, await HA.grid("miles", x1, s2.legs.mine.target));
// The board: where to head, with which way.
// Where tracking last had you (it knows your games first, as it does in the app).
const feed = (at) => A.page.evaluate(async (at) => { const t = await import("/src/lib/squares-tracker.ts"); await t.refreshSquareGames(true); t.feedSquares([{ ...at, t: Date.now() }]); }, at);
await feed(DOWNTOWN);
const draw = (P, id) => P.page.evaluate(async (id) => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const { SquaresBoard } = await import("/src/components/city-squares.tsx");
  document.getElementById("sq")?.remove();
  const el = document.createElement("div"); el.id = "sq"; el.style.cssText = "position:fixed;inset:0;z-index:9999;overflow:auto;background:var(--color-bg)";
  document.body.append(el);
  createRoot(el).render(React.createElement(SquaresBoard, { api: { board: { id, role: "owner", kind: "squares" } } }));
  await new Promise((res) => setTimeout(res, 3500));
  return el.innerText;
}, id);
let seen = await draw(A, board.id);
check("Ann's board, at the top: leg 3, head for the X, how far and which way", /^✕\s*Leg 3: Head for the X, [\d.]+ mi (north|south|east|west|northeast|northwest|southeast|southwest)\./.test(seen.trim()) && /1 legs/.test(seen), seen.slice(0, 400));
await A.page.screenshot({ path: "tests/browser/.run/legs-board.png" });
await A.page.evaluate(() => document.getElementById("sq")?.remove());

// A classic game (no legs): after a card, the nearest gap, until you're filling squares again.
const b2 = (await A.call(BK, "createBoard", { kind: "squares" })).ok;
await A.call(SQ, "setupSquares", { id: b2.id, city: "Columbus", state: "OH", zoom: 16, mode: "together", travel: "car", cards: true, legs: false, ...real });
const send2 = async (list) => (await A.call(SQ, "addSquares", { id: b2.id, squares: await HA.pack(list), at: Date.now(), last: Date.now() })).ok;
await send2([here]);
seen = await draw(A, b2.id);
check("no legs, no card just done: no hint", !/Where next/.test(seen), seen.slice(0, 300));
await A.page.waitForTimeout(1200);
await A.call(SQ, "devDealCard", { id: b2.id, card: "wild" });
await feed(DOWNTOWN);
s = (await A.call(SQ, "squaresState", { id: b2.id })).ok;
check("no legs in a classic game", !s.legs && s.played[0]?.card === "wild", { legs: s.legs, played: s.played });
seen = await draw(A, b2.id);
check("a card just done: where next? the nearest gap", /Where next\?: The nearest gap is ([\d]+ ft|[\d.]+ mi) \w+/.test(seen), seen.slice(0, 300));
await A.page.screenshot({ path: "tests/browser/.run/legs-hint.png" });
await A.page.waitForTimeout(1200);
await send2([(await HA.grid("near", here))[0]]);
seen = await draw(A, b2.id);
check("filling squares again: the hint's gone", !/Where next/.test(seen), seen.slice(0, 300));
// Holding a card: that's what's next, with which way to its square, on the board and on the map's panel.
await A.call(SQ, "devDealCard", { id: b2.id, card: "middle" });
await feed(DOWNTOWN);
seen = await draw(A, b2.id);
check("holding a card: it's what's next, with how far to its square", /^🃏\s*[^:]+: .+ Nearest: ([\d]+ ft|[\d.]+ mi) \w+\./.test(seen.trim()), seen.slice(0, 300));
const hud = await A.page.evaluate(async (id) => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const { GameHud } = await import("/src/components/city-squares.tsx");
  const { squaresState } = await import("/src/lib/city-squares.ts");
  const state = await squaresState({ data: { id } });
  document.getElementById("sq")?.remove();
  const el = document.createElement("div"); el.id = "sq"; el.style.cssText = "position:fixed;top:0;left:0;z-index:9999";
  document.body.append(el);
  createRoot(el).render(React.createElement(GameHud, { state, spots: 0, onOpen: () => {} }));
  await new Promise((res) => setTimeout(res, 800));
  return el.innerText;
}, b2.id);
check("the map's game panel says it too", /: .+ Nearest: ([\d]+ ft|[\d.]+ mi) \w+/.test(hud), hud);
await A.page.screenshot({ path: "tests/browser/.run/next-hud.png" });
await A.page.evaluate(() => document.getElementById("sq")?.remove());
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) process.exitCode = 1; else console.log("ALL PASS");
