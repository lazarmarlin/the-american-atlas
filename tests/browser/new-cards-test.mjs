// City squares: cards come more often (by square size, and for sure after a long stretch), and the new cards work.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 700)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `newcards-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(2500); await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const out = await page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const Bk = await import("/src/lib/boards.ts"); const S = await import("/src/lib/city-squares.ts"); const C = await import("/src/lib/square-cards.ts");
  const towns = await (await import("/src/lib/towns-overlay.ts")).loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH"); const grid = g.gridFor(town.geometry, 17);
  const b = await Bk.createBoard({ data: { kind: "squares" } });
  await S.setupSquares({ data: { id: b.id, geoid: town.properties.geoid, city: "Columbus", state: "OH", zoom: 17, mode: "together", travel: "car", cards: true, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) } });
  // Squares in a snake across the grid, each next to the last (rows left to right, then right to left).
  const all = [];
  for (let y = 0; y < grid.h; y++) { const row = []; for (let x = 0; x < grid.w; x++) { const i = x + y * grid.w; if (g.inGrid(grid, i)) row.push(i); } all.push(...(y % 2 ? row.reverse() : row)); }
  let next = 0;
  const send = async (n) => { const sq = all.slice(next, next + n); next += n; const t = Date.now(); return S.addSquares({ data: { id: b.id, squares: g.packSquares(sq), at: t, last: t } }); };
  const clear = () => S.devDealCard({ data: { id: b.id, card: "wild" } });
  // 1. One square at a time: how often cards come, and the longest stretch without one.
  const every = C.cardEvery(17);
  let deals = 0, gap = 0, maxGap = 0;
  for (let k = 0; k < 150; k++) {
    const r = await send(1);
    if (r.dealt) { deals++; maxGap = Math.max(maxGap, gap); gap = 0; if (!r.dealt.wild) await clear(); } else if (r.added) gap++;
  }
  maxGap = Math.max(maxGap, gap);
  const center = (n) => g.squareCenter(grid, n);
  const mineNow = async () => { const st = await S.squaresState({ data: { id: b.id } }); return st; };
  const play = (square, extra = {}) => { const [lat, lon] = center(square); return S.playCard({ data: { id: b.id, square, lat, lon, ...extra } }); };
  const res = { every, deals, maxGap };
  // 2. Head for the edge.
  let d = (await S.devDealCard({ data: { id: b.id, card: "side" } })).dealt;
  res.side = { n: d.grid?.squares.length, side: g.sideOf(grid, d.grid?.squares ?? []), done: (await play(d.grid.squares[0])).done };
  // 3. X marks the spot: one square, about half a mile to a mile off.
  const from = all[next];
  d = (await S.devDealCard({ data: { id: b.id, card: "x", from } })).dealt;
  const t = d.grid?.squares[0];
  const [fx, fy] = [from % grid.w, Math.floor(from / grid.w)]; const [tx, ty] = [t % grid.w, Math.floor(t / grid.w)];
  res.x = { squares: d.grid?.squares.length, dist: Math.hypot(tx - fx, ty - fy), wrong: (await play(from)).done, done: (await play(t)).done };
  // 4. Round trip: back too soon refused; three new squares then back works.
  const st0 = await mineNow(); const have0 = new Set(Object.values(st0.firsts).flatMap((p) => g.unpackSquares(p)));
  const fresh = all.slice(next).filter((n) => !have0.has(n));
  const home = fresh[0];
  d = (await S.devDealCard({ data: { id: b.id, card: "loop", from: home } })).dealt;
  const tooSoon = await play(home, { run: [fresh[1]] });
  const loopOk = await play(home, { run: [fresh[1], fresh[2], fresh[3]] });
  const stL = await mineNow(); const haveL = new Set(Object.values(stL.firsts).flatMap((p) => g.unpackSquares(p)));
  res.loop = { card: d.card, squares: d.grid?.squares, tooSoon, loopOk };
  next += 10;
  // 5. Beat the clock: five in a row inside ten minutes works; too slow refused.
  d = (await S.devDealCard({ data: { id: b.id, card: "rush" } })).dealt;
  // Five squares in a row, side by side, none of them yours yet.
  const stR = await mineNow(); const haveR = new Set(Object.values(stR.firsts).flatMap((p) => g.unpackSquares(p)));
  let five = [];
  for (let i = 0; i < grid.w * grid.h && !five.length; i++) { const run = [0, 1, 2, 3, 4].map((k) => i + k); if (run.every((n) => g.inGrid(grid, n) && !haveR.has(n) && Math.floor(n / grid.w) === Math.floor(i / grid.w))) five = run; }
  const now = Date.now();
  const slow = await play(five[4], { run: five, times: [now - 11 * 60_000, now - 8 * 60_000, now - 5 * 60_000, now - 2 * 60_000, now] });
  const dealtAt = d.at;
  const quick = await play(five[4], { run: five, times: [dealtAt + 1000, dealtAt + 2000, dealtAt + 3000, dealtAt + 4000, Date.now()] });
  res.rush = { slow, quick };
  next += 5;
  // 6. Lucky break: three empty squares next to yours, yours.
  const before = (await mineNow()).players?.find?.((p) => p.me)?.count;
  d = (await S.devDealCard({ data: { id: b.id, card: "gift", from: all[next - 1] } })).dealt;
  const gift = g.unpackSquares(d.gift ?? "");
  const st = await mineNow();
  const have = new Set(Object.values(st.firsts).flatMap((p) => g.unpackSquares(p)).filter((n) => !gift.includes(n)));
  res.gift = { wild: d.wild, n: gift.length, touching: gift.every((n) => g.neighbors(grid, n).some((m) => have.has(m) || gift.includes(m))), yours: gift.every((n) => !have.has(n)), holding: st.holding[st.me] ?? null };
  // 7. Every card has its own drawing, and new everyday kinds have map pictures.
  const G = await import("/src/lib/glyphs.ts"); const I = await import("/src/lib/spot-icons.ts");
  res.glyphs = C.SQUARE_CARDS.filter((c) => !G.CARD_GLYPHS[c.id] || !G.GLYPHS[G.CARD_GLYPHS[c.id]]).map((c) => c.id);
  res.looks = Object.keys(C.SPOT_KINDS).filter((k) => k !== "ball" && !I.SPOT_LOOKS[k]);
  res.ids = C.SQUARE_CARDS.length === new Set(C.SQUARE_CARDS.map((c) => c.id)).size;
  return res;
});
console.log(JSON.stringify(out));
check(`cards come about 1 in ${out.every} new squares (Small squares): ${out.deals} in 150`, out.deals >= 18 && out.deals <= 60, out);
check(`never more than ${Math.round(out.every * 2.5)} new squares without one`, out.maxGap <= Math.round(out.every * 2.5), out);
check("Head for the edge: one side lit up, standing on it does it", out.side.n > 3 && out.side.side && out.side.done === true, out.side);
check("X marks the spot: one square about half a mile to a mile off; only that square does it", out.x.squares === 1 && out.x.dist >= 2.5 && out.x.dist <= 6 && out.x.wrong === false && out.x.done === true, out.x);
check("Round trip: back too soon refused, after three new squares it's done", out.loop.card === "loop" && out.loop.tooSoon.done === false && /Three new squares/.test(out.loop.tooSoon.why) && out.loop.loopOk.done === true, out.loop);
check("Beat the clock: too slow refused, five inside ten minutes done", out.rush.slow.done === false && out.rush.quick.done === true, out.rush);
check("Lucky break: three squares touching yours are yours, nothing to hold", out.gift.wild && out.gift.n === 3 && out.gift.touching && out.gift.holding === null, out.gift);
check("every card has its own drawing; every everyday kind a map picture; ids unique", !out.glyphs.length && !out.looks.length && out.ids, out);
// The deck sheet, to look at.
await page.evaluate(async () => {
  const RM = await import("/node_modules/.vite/deps/react.js"); const React = RM.createElement ? RM : RM.default; const RD = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = RD.createRoot ?? RD.default?.createRoot;
  const { SquareCardArt } = await import("/src/components/square-card-art.tsx"); const { SQUARE_CARDS } = await import("/src/lib/square-cards.ts");
  const fresh = ["gameday","zoo","campus","light","cave","mall","planes","summit","line","ships","coffee","sweet","books","art","wish","dogs","view","picnic","putt","bowl","arcade","thrift","wash","pizza","donut","bread","side","x","loop","rush","gift"];
  const host = document.createElement("div"); host.style.cssText = "position:fixed;inset:0;z-index:9999;background:#141310;display:flex;flex-wrap:wrap;gap:8px;padding:10px;align-content:flex-start;overflow:auto";
  document.body.appendChild(host);
  createRoot(host).render(React.createElement(React.Fragment, null, SQUARE_CARDS.filter((c) => fresh.includes(c.id)).map((c) => React.createElement(SquareCardArt, { key: c.id, id: c.id, width: 68 }))));
});
await page.waitForTimeout(1000);
await page.screenshot({ path: "tests/browser/.run/new-cards.png", fullPage: true });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close(); process.exit(fails ? 1 : 0);
