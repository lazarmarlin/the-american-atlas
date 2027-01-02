import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag, geo) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: geo });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}
const F = "/src/lib/friends.ts", BK = "/src/lib/boards.ts", SQ = "/src/lib/city-squares.ts";
const A = await person("ann", { latitude: 39.9612, longitude: -82.9988 });
const B = await person("bea", { latitude: 39.9612, longitude: -82.9988 });
await B.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const tId = (await A.call(F, "listFriends")).ok[0].id;
await B.page.close();
const P = A.page;
await P.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await P.reload(); await P.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await P.waitForTimeout(7000);
// ---- Start a game from the board screen.
const openBoards = async () => {
  const dlg = P.getByRole("dialog", { name: "Boards" });
  if (await dlg.count()) return dlg;
  await P.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Boards")?.click());
  await P.waitForTimeout(1800);
  return P.getByRole("dialog", { name: "Boards" });
};
let dlg = await openBoards();
await dlg.getByRole("button", { name: "Play", exact: true }).click(); await P.waitForTimeout(300);
await if (!(await dlg.getByTestId("board-starters").count())) { await dlg.getByRole("button", { name: "New board" }).click(); await P.waitForTimeout(300); } await dlg.getByTestId("board-starters").getByRole("button", { name: /^City squares/ }).first().click(); await P.waitForTimeout(2500);
await dlg.getByLabel("City or town").fill("Columbus, oh"); await P.waitForTimeout(600);
// (force: the search list is never "stable" to Playwright while the setup settles; a person taps it fine.)
await dlg.getByRole("button", { name: "Columbus, OH" }).click({ force: true }); await P.waitForTimeout(800);
const sizes = await dlg.locator("button[aria-pressed]").filter({ hasText: /squares|Too many/ }).allInnerTexts();
console.log("  sizes:", JSON.stringify(sizes.map((t) => t.replace(/\s+/g, " "))));
check("sizes with counts; tiny is too many for Columbus", sizes.some((t) => /Big.*2,674 squares/s.test(t)) && sizes.some((t) => /Tiny.*Too many/s.test(t)), sizes);
check("bigger sizes too: Huge and Giant", sizes.some((t) => /Huge.*about 8 blocks/s.test(t)) && sizes.some((t) => /Giant.*about a mile/s.test(t)), sizes);
// Quick start: one tap sets the lot.
const presets = dlg.getByRole("radiogroup", { name: "Quick start" }).getByRole("radio");
check("quick start: five setups", (await presets.count()) === 5, await presets.allInnerTexts());
await presets.filter({ hasText: "Chain race" }).click(); await P.waitForTimeout(400);
const big = await dlg.locator("button[aria-pressed=true]").filter({ hasText: /squares/ }).innerText();
check("Chain race: chain mode, big squares (400 or fewer)", (await dlg.getByRole("button", { name: "Chain race", exact: true }).getAttribute("aria-pressed")) === "true" && /(Huge|Giant)/.test(big) && Number(big.match(/([\d,]+) squares/)?.[1].replace(/,/g, "")) <= 400, big);
check("…and it's marked as picked, and big sizes say they suit chain races", (await presets.filter({ hasText: "Chain race" }).getAttribute("aria-checked")) === "true" && /good for chain races/.test(big));
await presets.filter({ hasText: "On foot" }).click(); await P.waitForTimeout(300);
check("On foot: walking, Together", (await dlg.getByRole("button", { name: "On foot", exact: true }).getAttribute("aria-pressed")) === "true" && (await dlg.getByRole("button", { name: "Together", exact: true }).getAttribute("aria-pressed")) === "true");
await dlg.getByRole("button", { name: "Car", exact: true }).click();
check("change anything after: no preset marked", (await presets.filter({ hasText: "On foot" }).getAttribute("aria-checked")) === "false");
await presets.filter({ hasText: /^Race/ }).click(); await P.waitForTimeout(300);
await dlg.getByRole("button", { name: /^Big/ }).click();
await dlg.getByRole("button", { name: "Race", exact: true }).click();
await dlg.getByRole("switch", { name: "Modifier cards" }).click();
await P.screenshot({ path: "tests/browser/.run/games/sq-setup.png" });
await dlg.getByRole("button", { name: /^Start · 2,674 squares/ }).click(); await P.waitForTimeout(3000);
check("game started: the card shows 0%", (await dlg.getByText("0%", { exact: true }).count()) === 1 && (await dlg.getByText(/0 of 2,674 squares/).count()) === 1);
check("and it's on the map", (await dlg.getByRole("button", { name: /On the map/ }).count()) === 1);
const boardId = (await A.call(BK, "listBoards")).ok.find((b) => b.kind === "squares").id;
await A.call(BK, "sendBoardTo", { id: boardId, thread: { kind: "friend", id: tId }, role: "check" });
await P.waitForTimeout(1500);
// ---- Drive east along Broad St through downtown (about 3 miles, ~30 mph, fixes every 10 s).
const t0 = await P.evaluate(() => Date.now());
const drive = []; for (let i = 0; i <= 24; i++) drive.push({ lat: 39.9625, lon: -83.03 + i * 0.0025, t: t0 + i * 10000 });
await P.evaluate((f) => window.atlasPushFixes(f), drive);
await P.waitForTimeout(1500);
const tr = await P.evaluate(async () => (await import("/src/lib/squares-tracker.ts")).squaresTrackerState());
console.log("  tracker:", JSON.stringify(tr));
await P.evaluate(async () => (await import("/src/lib/squares-tracker.ts")).flushSquares()); await P.waitForTimeout(1500);
let st = (await A.call(SQ, "squaresState", { id: boardId })).ok;
const un = (t) => { if (!t) return []; let last = 0; return t.split(".").map((p) => (last += parseInt(p, 36))); };
const mine = un(st.firsts[st.me]);
console.log("  ann's squares after the drive:", mine.length);
check("a 3-mile drive fills a line of squares (every one on the way)", mine.length >= 9 && mine.length <= 14, mine.length);
// ---- Wall in a 2×2 pocket: drive the ring of squares around it.
const ring = await P.evaluate(async ([zoom]) => {
  const g = await import("/src/lib/city-grid.ts");
  const st = await (await import("/src/lib/city-squares.ts")).squaresState({ data: { id: document.__board } }).catch(() => null);
  return null;
}, [16]);
const loop = await P.evaluate(async (id) => {
  const g = await import("/src/lib/city-grid.ts");
  const s = await (await import("/src/lib/city-squares.ts")).squaresState({ data: { id } });
  const game = s.game; const z = game.zoom;
  // A 2×2 pocket a few squares north of downtown: tile x/y of a point, then the ring around it.
  const px = Math.floor(g.tileX(-82.99, z)), py = Math.floor(g.tileY(39.985, z));
  const c = (x, y) => ({ lat: g.latOf(y + 0.5, z), lon: g.lonOf(x + 0.5, z) });
  const path = [];
  for (let x = px - 1; x <= px + 2; x++) path.push(c(x, py - 1));
  for (let y = py; y <= py + 2; y++) path.push(c(px + 2, y));
  for (let x = px + 1; x >= px - 1; x--) path.push(c(x, py + 2));
  for (let y = py + 1; y >= py - 1; y--) path.push(c(px - 1, y));
  const grid = { zoom: z, x0: game.x0, y0: game.y0, w: game.w, h: game.h, mask: g.maskFromText(game.mask), count: game.total };
  const pocket = [[px, py], [px + 1, py], [px, py + 1], [px + 1, py + 1]].map(([x, y]) => (x - game.x0) + (y - game.y0) * game.w);
  return { path, pocket, inCity: pocket.every((n) => g.inGrid(grid, n)) };
}, boardId);
check("(the test pocket is inside Columbus)", loop.inCity, loop);
const t1 = await P.evaluate(() => Date.now());
await P.evaluate(([path, t1]) => window.atlasPushFixes(path.map((p, i) => ({ ...p, t: t1 + i * 15000 }))), [loop.path, t1]);
await P.waitForTimeout(1000);
await P.evaluate(async () => (await import("/src/lib/squares-tracker.ts")).flushSquares()); await P.waitForTimeout(1500);
st = (await A.call(SQ, "squaresState", { id: boardId })).ok;
const view = await P.evaluate(async (st) => { const m = await import("/src/components/city-squares.tsx"); const v = m.readSquares(st); return { walled: [...v.walled.keys()], done: v.done, percent: v.percent, block: v.block }; }, st);
console.log("  after the loop:", JSON.stringify({ walled: view.walled, done: view.done, block: view.block }));
check("driving the ring walls in the 2×2 pocket: it fills", loop.pocket.every((n) => view.walled.includes(n)) && view.walled.length >= 4, { pocket: loop.pocket, walled: view.walled });
check("the pocket's squares weren't visited (counted by the rule)", loop.pocket.every((n) => !un(st.firsts[st.me]).includes(n)));
check("biggest block counts the pocket with its ring (4×4)", view.block >= 4, view.block);
// Screenshot: the card.
dlg = await openBoards();
await dlg.getByRole("button", { name: /^Columbus squares/ }).first().click().catch(() => {}); await P.waitForTimeout(2500);
await P.screenshot({ path: "tests/browser/.run/games/sq-card.png" });
await P.getByRole("button", { name: /Back/ }).first().click().catch(() => {}); await P.waitForTimeout(600);
await P.getByRole("button", { name: /Back/ }).first().click().catch(() => {}); await P.waitForTimeout(600);
// ---- The main map draws the game.
await P.keyboard.press("Escape").catch(() => {});
await P.waitForTimeout(2500);
const feats = await P.evaluate(() => { const d = window.__atlasMap.getSource("city-squares")?.serialize().data; return d ? { n: d.features.length, filled: d.features.filter((f) => f.properties.s === "filled").length, walled: d.features.filter((f) => f.properties.s === "walled").length } : null; });
console.log("  on the map:", JSON.stringify(feats));
await P.getByRole("button", { name: "Move the menu down" }).click().catch(() => {});
await P.evaluate(() => window.__atlasMap.jumpTo({ center: [-82.995, 39.975], zoom: 12.6 })); await P.waitForTimeout(2500);
await P.screenshot({ path: "tests/browser/.run/games/sq-map.png" });
check("the map shows the squares, filled and walled-in ones marked", feats && feats.filled >= 9 && feats.walled === 4, feats);
// ---- Bea joins and races: squares ann already has stay ann's.
const B2 = await person("bea2", { latitude: 39.96, longitude: -83.0 });
await B2.page.close();
const Bp = await browser.newContext({ viewport: { width: 390, height: 844 } });
// (sign in as bea again in a fresh page)
const bpage = await Bp.newPage();
await bpage.goto(BASE + "/"); await bpage.waitForTimeout(2500);
await bpage.evaluate(async (email) => fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9" }) }), `bea-${stamp}@test.dev`);
const bcall = (mod, fn, data) => bpage.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const packed = (list) => { const s = [...list].sort((a, b) => a - b); let last = 0; return s.map((n) => { const g = n - last; last = n; return g.toString(36); }).join("."); };
const theirs = mine.slice(0, 3);
await bcall(SQ, "addSquares", { id: boardId, squares: packed([...theirs, loop.pocket[0]]), at: Date.now() });
st = (await bcall(SQ, "squaresState", { id: boardId })).ok;
check("bea can play (shared to play along)", !!st && st.players.length === 2, st?.players);
const bMine = un(st.firsts[st.me]);
check("race: squares ann got to first stay hers", theirs.every((n) => !bMine.includes(n)), bMine);
check("race: bea visiting a walled-in square of ann's takes it (it was only walled, not visited)", bMine.includes(loop.pocket[0]), bMine);
const lb = (await A.call(BK, "listBoards")).ok.find((b) => b.id === boardId);
check("board list: title and how far along", lb?.title === "Columbus squares" && /of 2,674 squares · Columbus/.test(lb?.summary ?? ""), lb);
check("no page errors", !A.errs.length, A.errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
