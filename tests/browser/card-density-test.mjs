// City squares: the card density slider. Picked at setup, and anyone playing can change it mid-game, for everyone.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500); await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ann"), B = await person("bea");
const F = "/src/lib/friends.ts", BK = "/src/lib/boards.ts", SQ = "/src/lib/city-squares.ts";

// The numbers.
const unit = await A.page.evaluate(async () => {
  const C = await import("/src/lib/square-cards.ts");
  return { normal: C.cardEvery(17), lots: C.cardEvery(17, 2.5), rare: C.cardEvery(17, 0.4), floor: C.cardEvery(16, 2.5), snap: C.cardRateOf(3), odd: C.cardRateOf("x"), stops: C.CARD_RATES.map((s) => s.name) };
});
check("Normal is the usual 1 in 5 (mid squares)", unit.normal === 5, unit);
check("Lots: 1 in 2; Rare: 1 in 12.5", unit.lots === 2 && unit.rare === 12.5, unit);
check("never more than one a square", unit.floor === 1.2 && unit.floor >= 1, unit);
check("odd rates snap to a stop (or Normal)", unit.snap === 2.5 && unit.odd === 1, unit);
check("five stops, Rare to Lots", unit.stops.join() === "Rare,Fewer,Normal,More,Lots", unit.stops);

// A game picked at Rare, shared with Bea.
await B.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const bId = (await A.call(F, "listFriends")).ok[0].id;
const board = await A.page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const Bk = await import("/src/lib/boards.ts"); const S = await import("/src/lib/city-squares.ts");
  const town = (await (await import("/src/lib/towns-overlay.ts")).loadTowns()).features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH");
  const grid = g.gridFor(town.geometry, 17);
  const b = await Bk.createBoard({ data: { kind: "squares" } });
  await S.setupSquares({ data: { id: b.id, geoid: town.properties.geoid, city: "Columbus", state: "OH", zoom: 17, mode: "together", travel: "car", cards: true, cardRate: 0.4, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) } });
  return b;
});
await A.call(BK, "sendBoardTo", { id: board.id, thread: { kind: "friend", id: bId }, role: "check" });
const rateOf = async (P) => (await P.call(SQ, "squaresState", { id: board.id })).ok?.game?.cardRate;
check("set up at Rare", (await rateOf(A)) === 0.4, await rateOf(A));
// Bea turns it up: it changes for Ann too.
const turned = await B.call(SQ, "setCardRate", { id: board.id, rate: 2.5 });
check("anyone playing can change it", turned.ok?.rate === 2.5, turned);
check("…and it changes for everyone", (await rateOf(A)) === 2.5 && (await rateOf(B)) === 2.5);
// More cards really means more: at Lots (1 in 2, sure after 5), 30 new squares always deal one.
const dealt = await A.page.evaluate(async (id) => {
  const g = await import("/src/lib/city-grid.ts"); const S = await import("/src/lib/city-squares.ts");
  const st = await S.squaresState({ data: { id } }); const grid = { ...st.game, mask: g.maskFromText(st.game.mask) };
  const all = []; for (let i = 0; i < grid.w * grid.h; i++) if (g.inGrid(grid, i)) all.push(i);
  const t = Date.now();
  return (await S.addSquares({ data: { id, squares: g.packSquares(all.slice(0, 30)), at: t, last: t } })).dealt;
}, board.id);
check("at Lots, a card comes quickly", !!dealt, dealt);
// Someone with no part in the game can't.
const C = await person("cal");
check("not playing: can't change it", !!(await C.call(SQ, "setCardRate", { id: board.id, rate: 1 })).err);

// On the board: the slider shows Lots; Ann slides it to Normal and it saves for everyone.
await A.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Boards")?.click()); await A.page.waitForTimeout(1800);
const dlg = A.page.getByRole("dialog", { name: "Boards" });
await dlg.getByRole("button", { name: /^Columbus squares/ }).first().click(); await A.page.waitForTimeout(2500);
const slider = dlg.getByRole("slider", { name: "How many cards" });
check("the board has the slider", (await slider.count()) === 1);
check("…showing Lots", (await slider.getAttribute("aria-valuetext")) === "Lots", await slider.getAttribute("aria-valuetext"));
check("…and says it's for everyone", (await dlg.getByText("Changes it for everyone in the game.").count()) === 1);
await slider.scrollIntoViewIfNeeded(); await slider.fill("2"); await A.page.waitForTimeout(1500);
check("slid to Normal: saved", (await rateOf(B)) === 1, await rateOf(B));
await A.page.screenshot({ path: "tests/browser/.run/sc/card-density.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) process.exitCode = 1; else console.log("ALL PASS");
