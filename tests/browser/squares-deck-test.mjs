import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 39.96, longitude: -83.0 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `deck-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(2500); await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
// ---- Setup from the screen: Columbus, cards on, see which cards can come up.
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Boards")?.click()); await page.waitForTimeout(1800);
const dlg = page.getByRole("dialog", { name: "Boards" });
await dlg.getByRole("button", { name: "Play", exact: true }).click(); await page.waitForTimeout(300);
await if (!(await dlg.getByTestId("board-starters").count())) { await dlg.getByRole("button", { name: "New board" }).click(); await page.waitForTimeout(300); } await dlg.getByTestId("board-starters").getByRole("button", { name: /^City squares/ }).first().click(); await page.waitForTimeout(2500);
await dlg.getByLabel("City or town").fill("Columbus, oh"); await page.waitForTimeout(600);
await dlg.getByRole("button", { name: "Columbus, OH" }).click(); await page.waitForTimeout(3500);
const deckLine = await dlg.getByText(/cards can come up here/).textContent().catch(() => "");
console.log("  " + deckLine);
check("setup shows which cards can come up inside Columbus", /\d+ cards can come up here/.test(deckLine ?? ""), deckLine);
await page.screenshot({ path: "tests/browser/.run/games/sq-deck-setup.png" });
await dlg.getByRole("button", { name: /^Start ·/ }).click(); await page.waitForTimeout(3000);
const out = await page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const Bk = await import("/src/lib/boards.ts"); const S = await import("/src/lib/city-squares.ts"); const C = await import("/src/lib/square-cards.ts"); const T = await import("/src/lib/squares-tracker.ts");
  const board = (await Bk.listBoards()).find((b) => b.kind === "squares");
  let st = await S.squaresState({ data: { id: board.id } });
  const game = st.game; const grid = { zoom: game.zoom, x0: game.x0, y0: game.y0, w: game.w, h: game.h, mask: g.maskFromText(game.mask), count: game.total };
  const all = []; for (let i = 0; i < grid.w * grid.h; i++) if (g.inGrid(grid, i)) all.push(i);
  let next = 0;
  const send = async (n) => { const sq = all.slice(next, next + n); next += n; const t = Date.now(); return S.addSquares({ data: { id: board.id, squares: g.packSquares(sq), at: t, last: t } }); };
  // Until a "go to" card is in hand (swapping timed / photo ones; a wild is done already).
  const res = { dealtKinds: [] };
  for (let k = 0; k < 60; k++) {
    st = await S.squaresState({ data: { id: board.id } });
    const held = st.holding[st.me];
    if (held && C.cardById(held.card).cats) break;
    if (held && st.swapsLeft > 0) { await S.swapCard({ data: { id: board.id } }); continue; }
    if (held) break;
    const r = await send(40); if (r.dealt) res.dealtKinds.push(r.dealt.card);
  }
  st = await S.squaresState({ data: { id: board.id } });
  const held = st.holding[st.me];
  res.card = held?.card; res.targets = held?.targets?.length ?? 0;
  res.allInside = (held?.targets ?? []).every(([, , lat, lon]) => g.squareAt(grid, lat, lon) >= 0);
  if (!held?.targets?.length) return res;
  // The place with the most room around it (so 450 ft from it isn't near another of the card's places).
  const dist = (a, b) => Math.hypot((a[2] - b[2]) * 69, (a[3] - b[3]) * 69 * Math.cos((a[2] * Math.PI) / 180)) * 5280;
  const roomy = [...held.targets].sort((a, b) => Math.min(...held.targets.filter((x) => x !== b).map((x) => dist(b, x)), 1e9) - Math.min(...held.targets.filter((x) => x !== a).map((x) => dist(a, x)), 1e9))[0];
  const [pid, pname, plat, plon] = roomy;
  res.place = pname;
  await T.refreshSquareGames(true);
  const k = 69 * Math.cos((plat * Math.PI) / 180);
  const ft = (f) => f / 5280;
  let t = Date.now() + 1000;
  // Driving right past it no longer counts: you have to stop and tap the card.
  T.feedSquares([{ lat: plat + ft(20) / 69, lon: plon - ft(400) / k, t: (t += 5000) }, { lat: plat + ft(20) / 69, lon: plon + ft(400) / k, t: (t += 5000) }]);
  await new Promise((r) => setTimeout(r, 1500));
  st = await S.squaresState({ data: { id: board.id } });
  res.afterDriveBy = st.holding[st.me]?.card ?? null;
  // The server checks the distance too.
  res.farPlay = await S.playCard({ data: { id: board.id, place: pid, lat: plat + ft(450) / 69, lon: plon } });
  res.pid = pid; res.plat = plat; res.plon = plon; res.board = board.id;
  // ...but in a new game it's fine.
  const b2 = await Bk.createBoard({ data: { kind: "squares" } });
  const towns = await (await import("/src/lib/towns-overlay.ts")).loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH");
  const grid2 = g.gridFor(town.geometry, 16);
  const file = await (await fetch("/atlas/places/OH.json")).json();
  const deck = {}; for (const c of C.SQUARE_CARDS) if (c.cats) deck[c.id] = c.cats.flatMap((cat) => file[cat] ?? []).filter((p) => g.squareAt(grid2, p.lat, p.lon) >= 0).slice(0, 300).map((p) => [p.id, p.name, p.lat, p.lon]);
  await S.setupSquares({ data: { id: b2.id, geoid: "x", city: "Second game", state: "OH", zoom: 16, mode: "together", travel: "car", cards: true, deck, x0: grid2.x0, y0: grid2.y0, w: grid2.w, h: grid2.h, mask: g.maskToText(grid2.mask) } });
  res.newGameHasPlace = (deck[res.card] ?? []).some(([id]) => id === pid);
  res.b2 = b2.id;
  res.deckSkips = C.SQUARE_CARDS.filter((c) => c.cats && !(deck[c.id] ?? []).length).map((c) => c.id);
  res.noCounty = !C.SQUARE_CARDS.some((c) => c.id === "county");
  return res;
});
console.log(JSON.stringify(out));
check("a 'go to' card points to places inside Columbus", out.targets > 0 && out.allInside, out);
check("driving right past it doesn't count any more", out.afterDriveBy === out.card, out);
check("the server turns away an 'I'm here' from 450 ft (the reach is 300)", out.farPlay?.done === false && /4[0-9]{2} ft from .*within 300 ft/.test(out.farPlay.why ?? ""), out.farPlay);
// At the place: open the card and tap I'm here.
const ftd = (f) => f / 5280 / 69;
await page.getByRole("button", { name: /Back/ }).first().click().catch(() => {}); await page.waitForTimeout(600);
await dlg.getByRole("button", { name: /^Columbus squares/ }).first().click(); await page.waitForTimeout(2500);
await page.screenshot({ path: "tests/browser/.run/games/sq-dbg.png" });
console.log("  out:", JSON.stringify({ card: out.card, targets: out.targets, board: out.board }));
await ctx.setGeolocation({ latitude: out.plat + ftd(450), longitude: out.plon });
await dlg.getByRole("button", { name: "I'm here", exact: true }).click(); await page.waitForTimeout(2000);
const notQuite = await dlg.getByText(/Not quite: .* is \d+ ft away/).count();
check("450 ft away: 'not quite', with how far", notQuite === 1);
await dlg.getByText("Your card").scrollIntoViewIfNeeded();
await page.screenshot({ path: "tests/browser/.run/games/sq-imhere.png" });
await ctx.setGeolocation({ latitude: out.plat + ftd(30), longitude: out.plon });
await dlg.getByRole("button", { name: new RegExp("I'm here$") }).first().click(); await page.waitForTimeout(2500);
check("30 ft away: tapping the card does it", (await page.getByText("City squares · card done").count()) === 1);
const after = await page.evaluate(async (id) => { const S = await import("/src/lib/city-squares.ts"); const st = await S.squaresState({ data: { id } }); return { held: st.holding[st.me] ?? null, played: st.played.length }; }, out.board);
check("the card's done, squares count again", after.held === null && after.played >= 1, after);
const replay = await page.evaluate(async ([id, pid, lat, lon]) => (await import("/src/lib/city-squares.ts")).playCard({ data: { id, place: pid, lat, lon } }), [out.board, out.pid, out.plat, out.plon]);
check("in this game that place can't do another card", replay.done !== true, replay);
check("in a new game the same place counts again", out.newGameHasPlace === true, out);
check("no 'new county' card any more", out.noCounty, out);
// ---- A county game.
check("the 'card done' pop-up shows", (await page.getByText("City squares · card done").count()) === 1);
await page.screenshot({ path: "tests/browser/.run/games/sq-card-done.png" });
await page.getByRole("button", { name: "Got it" }).click(); await page.waitForTimeout(400);
await page.getByRole("button", { name: /Back/ }).first().click(); await page.waitForTimeout(800);
await if (!(await dlg.getByTestId("board-starters").count())) { await dlg.getByRole("button", { name: "New board" }).click(); await page.waitForTimeout(300); } await dlg.getByTestId("board-starters").getByRole("button", { name: /^City squares/ }).first().click(); await page.waitForTimeout(2000);
await dlg.getByRole("button", { name: "County", exact: true }).click(); await page.waitForTimeout(3500);
await dlg.getByLabel("County", { exact: true }).fill("franklin, oh");
await page.waitForTimeout(600);
const ch = await dlg.locator("ul button").allInnerTexts();
console.log("  county hits:", JSON.stringify(ch));
check("counties searchable", ch.some((h) => /Franklin County, OH/.test(h)), ch);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
