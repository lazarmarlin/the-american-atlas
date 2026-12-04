import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `cards-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(2500); await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const out = await page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const Bk = await import("/src/lib/boards.ts"); const S = await import("/src/lib/city-squares.ts"); const C = await import("/src/lib/square-cards.ts"); const M = await import("/src/lib/marks.ts");
  const towns = await (await import("/src/lib/towns-overlay.ts")).loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH"); const grid = g.gridFor(town.geometry, 17);
  const b = await Bk.createBoard({ data: { kind: "squares" } });
  await S.setupSquares({ data: { id: b.id, geoid: town.properties.geoid, city: "Columbus", state: "OH", zoom: 17, mode: "together", travel: "car", cards: true, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) } });
  const all = []; for (let i = 0; i < grid.w * grid.h; i++) if (g.inGrid(grid, i)) all.push(i);
  let next = 0; const log = [];
  const send = async (n) => { const sq = all.slice(next, next + n); next += n; const t = Date.now(); return S.addSquares({ data: { id: b.id, squares: g.packSquares(sq), at: t, last: t } }); };
  // Collect until a card that isn't wild is dealt.
  let dealt = null, wilds = 0;
  for (let k = 0; k < 40 && !dealt; k++) { const r = await send(30); if (r.dealt) { if (r.dealt.wild) wilds++; else dealt = r.dealt; } }
  let st = await S.squaresState({ data: { id: b.id } });
  log.push({ dealt, wilds, holding: st.holding[st.me] });
  // While holding it, nothing counts.
  const blocked = await send(5);
  // Swap away anything that has to wait or needs a photo, so the test can do it now.
  let held = st.holding[st.me]?.card; let swaps = 0;
  while (held && (C.cardById(held).wait || C.cardById(held).photo || C.cardById(held).wild || C.cardById(held).county) && swaps < 3) { const r = await S.swapCard({ data: { id: b.id } }); held = r.dealt.wild ? null : r.dealt.card; swaps++; st = await S.squaresState({ data: { id: b.id } }); held = st.holding[st.me]?.card ?? null; }
  const card = held ? C.cardById(held) : null;
  // Do what it says: add a place of its kind (or a county).
  let doneIt = null;
  if (card && (card.cats || card.county)) {
    const category = card.county ? "county" : card.cats[0];
    // A real place of that kind from the atlas (a county for the county card).
    let place = null;
    if (card.county) { const c = await (await fetch("/atlas/counties/OH.json")).json(); const row = (Array.isArray(c) ? c : c.counties ?? c.features ?? [])[0]; place = { id: row.id ?? row.properties?.id, name: row.name ?? row.properties?.name }; }
    else { const all = await (await fetch("/atlas/places/OH.json")).json(); for (const cat of card.cats) { const list = all[cat]; if (Array.isArray(list) && list.length) { const r = list[0]; place = { id: r.id ?? r[0], name: r.name ?? r[1], cat }; break; } } }
    doneIt = place ? await M.saveMark({ data: { id: place.id, name: place.name, category: place.cat ?? category, state: "OH", lat: 39.96, lon: -83, points: 0, sys: "", paths: [], visitedOn: null, note: "", photo: "", visits: [] } }).then(() => place).catch((e) => "err " + e.message) : "no place";
  }
  st = await S.squaresState({ data: { id: b.id } });
  const after = await send(5);
  return { log, blocked, swaps, card: card?.id, doneIt, holdingAfter: st.holding[st.me] ?? null, played: st.played.length, swapsLeft: st.swapsLeft, after, boardId: b.id };
});
console.log(JSON.stringify(out));
check("collecting squares deals a card now and then", !!out.log[0].dealt && out.log[0].holding?.card === out.log[0].dealt.card, out.log);
check("holding a card: squares don't count", out.blocked.added === 0 && out.blocked.blocked === true, out.blocked);
check("doing what the card says checks it off", out.card ? out.holdingAfter === null && out.played >= 1 : true, out);
check("then squares count again", out.card ? out.after.added === 5 : true, out.after);
check("swaps are limited", out.swapsLeft === 3 - out.swaps, out);
// The card UI: the board shows your card; the dealt pop-up.
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Boards")?.click()); await page.waitForTimeout(1800);
const dlg = page.getByRole("dialog", { name: "Boards" });
await dlg.getByRole("button", { name: /^Columbus squares/ }).first().click(); await page.waitForTimeout(2500);
check("board shows the cards section", (await dlg.getByText("Your card").count()) === 1);
await dlg.getByText("Your card").scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
await page.screenshot({ path: "tests/browser/.run/games/sq-cards-board.png" });
await page.evaluate(async () => (await import("/src/lib/squares-map.ts")).cardDealt("x", "historic"));
await page.waitForTimeout(800);
check("a dealt card pops up", (await page.getByRole("dialog", { name: "You drew a card" }).count()) === 1);
await page.screenshot({ path: "tests/browser/.run/games/sq-dealt.png" });
await page.getByRole("button", { name: "Got it" }).click(); await page.waitForTimeout(400);
check("and goes on Got it", (await page.getByRole("dialog", { name: "You drew a card" }).count()) === 0);
// A sheet of every card.
await page.evaluate(async () => {
  const RM = await import("/node_modules/.vite/deps/react.js"); const React = RM.createElement ? RM : RM.default; const RD = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = RD.createRoot ?? RD.default?.createRoot;
  const { SquareCardArt } = await import("/src/components/square-card-art.tsx"); const { SQUARE_CARDS } = await import("/src/lib/square-cards.ts");
  const host = document.createElement("div"); host.style.cssText = "position:fixed;inset:0;z-index:9999;background:#141310;display:flex;flex-wrap:wrap;gap:10px;padding:14px;align-content:flex-start";
  document.body.appendChild(host);
  createRoot(host).render(React.createElement(React.Fragment, null, SQUARE_CARDS.map((c) => React.createElement(SquareCardArt, { key: c.id, id: c.id, width: 82 }))));
});
await page.waitForTimeout(800);
await page.screenshot({ path: "tests/browser/.run/games/sq-deck.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
