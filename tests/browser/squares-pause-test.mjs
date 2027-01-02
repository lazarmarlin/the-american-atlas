import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 39.96, longitude: -83.0 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const F = "/src/lib/friends.ts", BK = "/src/lib/boards.ts", SQ = "/src/lib/city-squares.ts";
const A = await person("ann"), B = await person("bea");
await B.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const tId = (await A.call(F, "listFriends")).ok[0].id;
// A Columbus race, shared.
const game = await A.page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const towns = await (await import("/src/lib/towns-overlay.ts")).loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH"); const grid = g.gridFor(town.geometry, 16);
  return { geoid: town.properties.geoid, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask), d: g.squareAt(grid, 39.9612, -82.9988) };
});
const board = (await A.call(BK, "createBoard", { kind: "squares" })).ok;
await A.call(SQ, "setupSquares", { id: board.id, city: "Columbus", state: "OH", zoom: 16, mode: "race", ...game });
await A.call(BK, "sendBoardTo", { id: board.id, thread: { kind: "friend", id: tId }, role: "check" });
const packed = (list) => { const s = [...list].sort((a, b) => a - b); let last = 0; return s.map((n) => { const g = n - last; last = n; return g.toString(36); }).join("."); };
const d = game.d;
const t0 = Date.now();
let r = await B.call(SQ, "addSquares", { id: board.id, squares: packed([d]), at: t0, last: t0 });
check("before any pause: squares count", r.ok?.added === 1, r);
// Ann has to leave: she pauses.
await A.page.waitForTimeout(1200);
r = await A.call(SQ, "pauseSquares", { id: board.id, on: true });
const pausedAt = Date.now();
let st = (await B.call(SQ, "squaresState", { id: board.id })).ok;
check("bea sees the game paused, by ann", st.paused && st.players.find((p) => p.id === st.paused.by)?.name === "ann", st.paused);
await B.page.waitForTimeout(1200);
r = await B.call(SQ, "addSquares", { id: board.id, squares: packed([d + 1]), at: Date.now(), last: Date.now() });
check("while paused, bea's squares don't count", r.ok?.added === 0 && r.ok?.paused === true, r);
r = await B.call(SQ, "addSquares", { id: board.id, squares: packed([d + 2]), at: pausedAt - 30000, last: pausedAt + 30000 });
check("a batch that runs into the pause is turned away", r.ok?.paused === true, r);
r = await B.call(SQ, "addSquares", { id: board.id, squares: packed([d + 3]), at: pausedAt - 30000, last: pausedAt - 20000 });
check("squares from before the pause, sent late, still count", r.ok?.added === 1, r);
// Bea's phone hadn't heard of the pause: its tracker learns it from the server and drops those squares.
const tr = await B.page.evaluate(async ([d]) => {
  const t = await import("/src/lib/squares-tracker.ts");
  await t.refreshSquareGames(true);
  return t.squaresTrackerState();
}, [d]);
check("bea's tracker knows the game", tr.length === 1, tr);
// Ann comes back: carries on from the card.
const P = A.page;
await P.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Boards")?.click()); await P.waitForTimeout(1800);
const dlg = P.getByRole("dialog", { name: "Boards" });
await dlg.getByRole("button", { name: /^Columbus squares/ }).first().click(); await P.waitForTimeout(2500);
check("the card says it's paused and by whom", (await dlg.getByText(/Paused by You since/).count()) === 1);
await P.screenshot({ path: "tests/browser/.run/games/sq-paused.png" });
await dlg.getByRole("button", { name: "Carry on" }).click(); await P.waitForTimeout(2000);
check("carry on: the banner goes", (await dlg.getByText(/Paused by/).count()) === 0 && (await dlg.getByRole("button", { name: "Pause" }).count()) === 1);
await B.page.waitForTimeout(1200);
r = await B.call(SQ, "addSquares", { id: board.id, squares: packed([d + 4]), at: Date.now(), last: Date.now() });
check("after carrying on, squares count again", r.ok?.added === 1, r);
r = await B.call(SQ, "addSquares", { id: board.id, squares: packed([d + 5]), at: pausedAt + 1000, last: pausedAt + 2000 });
check("but squares from the paused stretch still don't", r.ok?.paused === true, r);
// The tracker: a pause it doesn't know about yet (bea pauses; ann's phone drives on).
await B.call(SQ, "pauseSquares", { id: board.id, on: true });
const drop = await P.evaluate(async () => {
  const t = await import("/src/lib/squares-tracker.ts");
  const now = Date.now();
  const fixes = []; for (let i = 0; i <= 10; i++) fixes.push({ lat: 39.9625, lon: -83.03 + i * 0.0025, t: now + i * 1000 });
  t.feedSquares(fixes);
  const before = t.squaresTrackerState()[0];
  await t.flushSquares();
  return { before, after: t.squaresTrackerState()[0] };
});
st = (await A.call(SQ, "squaresState", { id: board.id })).ok;
const un = (x) => { if (!x) return []; let last = 0; return x.split(".").map((p) => (last += parseInt(p, 36))); };
console.log("  tracker:", JSON.stringify(drop));
check("a pause the phone hadn't heard of: its squares are dropped, none added", drop.before.pending > 0 && drop.after.pending === 0 && un(st.firsts[st.me]).length === 0, { drop, ann: un(st.firsts[st.me]) });
// While it knows it's paused, the tracker doesn't even pick squares up.
const quiet = await P.evaluate(async () => {
  const t = await import("/src/lib/squares-tracker.ts");
  const now = Date.now();
  t.feedSquares([{ lat: 39.98, lon: -83.0, t: now + 20000 }, { lat: 39.98, lon: -82.98, t: now + 30000 }]);
  return t.squaresTrackerState()[0];
});
check("knowing it's paused, tracking picks nothing up", quiet.pending === 0, quiet);
await B.call(SQ, "pauseSquares", { id: board.id, on: false });
// ---- Parks: a national park game from the setup screen.
await P.getByRole("button", { name: /Back/ }).first().click(); await P.waitForTimeout(800);
await dlg.getByRole("button", { name: "Play", exact: true }).click().catch(() => {}); await P.waitForTimeout(300);
await if (!(await dlg.getByTestId("board-starters").count())) { await dlg.getByRole("button", { name: "New board" }).click(); await P.waitForTimeout(300); } await dlg.getByTestId("board-starters").getByRole("button", { name: /^City squares/ }).first().click(); await P.waitForTimeout(2000);
await dlg.getByRole("button", { name: "National park", exact: true }).click(); await P.waitForTimeout(3000);
await dlg.getByLabel("Park name").fill("smoky"); await P.waitForTimeout(600);
const hits = await dlg.locator("ul button").allInnerTexts();
console.log("  hits:", JSON.stringify(hits));
check("national park search by any word", hits.some((h) => /Great Smoky/.test(h)), hits);
await dlg.getByRole("button", { name: /Great Smoky/ }).first().click(); await P.waitForTimeout(800);
const sizes = await dlg.locator("button[aria-pressed]").filter({ hasText: /squares|Too many|None/ }).allInnerTexts();
console.log("  sizes:", JSON.stringify(sizes.map((t) => t.replace(/\s+/g, " "))));
await P.screenshot({ path: "tests/browser/.run/games/sq-park.png" });
await dlg.getByRole("button", { name: /^Start ·/ }).click(); await P.waitForTimeout(3000);
const parkBoard = (await A.call(BK, "listBoards")).ok.find((b) => /Great Smoky/.test(b.title));
check("a national park game starts", !!parkBoard && /of [\d,]+ squares · Great Smoky/.test(parkBoard.summary ?? ""), parkBoard);
const ps = (await A.call(SQ, "squaresState", { id: parkBoard.id })).ok;
check("it's saved as a national park", ps.game?.place === "national", ps.game?.place);
// State parks list loads too.
await P.getByRole("button", { name: /Back/ }).first().click(); await P.waitForTimeout(800);
await if (!(await dlg.getByTestId("board-starters").count())) { await dlg.getByRole("button", { name: "New board" }).click(); await P.waitForTimeout(300); } await dlg.getByTestId("board-starters").getByRole("button", { name: /^City squares/ }).first().click(); await P.waitForTimeout(2000);
await dlg.getByRole("button", { name: "State park", exact: true }).click(); await P.waitForTimeout(3000);
await dlg.getByLabel("Park name").fill("hocking"); await P.waitForTimeout(600);
const sh = await dlg.locator("ul button").allInnerTexts();
console.log("  state hits:", JSON.stringify(sh));
check("state parks searchable", sh.length > 0, sh);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
