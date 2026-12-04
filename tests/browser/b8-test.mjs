import http from "node:http";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
// Stand-in Overpass: around downtown Columbus, ball fields of different sports and a playground.
const overpass = http.createServer((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ elements: [
  { type: "node", id: 1, lat: 39.9612, lon: -82.9988, tags: { amenity: "library", name: "Main Library" } },
  { type: "way", id: 11, center: { lat: 39.958, lon: -83.0 }, tags: { leisure: "pitch", sport: "baseball" } },
  { type: "way", id: 12, center: { lat: 39.965, lon: -82.99 }, tags: { leisure: "pitch", sport: "basketball", name: "Hoops" } },
  { type: "way", id: 13, center: { lat: 39.97, lon: -83.005 }, tags: { leisure: "pitch", sport: "american_football" } },
  { type: "way", id: 14, center: { lat: 39.952, lon: -82.995 }, tags: { leisure: "playground" } },
  { type: "way", id: 15, center: { lat: 39.975, lon: -82.985 }, tags: { leisure: "pitch" } },
] })); }).listen(8099);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation", "camera"], geolocation: { latitude: 39.96, longitude: -83 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const P = await ctx.newPage(); const errs = []; P.on("pageerror", (e) => errs.push(e.message));
await P.goto(BASE + "/"); await P.waitForTimeout(3000);
await P.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `b8-${Date.now()}@test.dev`);
await P.goto(BASE + "/"); await P.waitForTimeout(3000); await P.getByRole("button", { name: "Skip" }).click().catch(() => {});
const nav = P.getByRole("navigation", { name: "Main" });

// 1. Friends' trail: 12 hours, fitted into 600 points.
const trail = await P.evaluate(async () => {
  const G = await import("/src/lib/ghost-trail.ts");
  const now = Date.now(); const pts = [];
  // 13 hours, a fix every 10 s, wandering ~15 m each.
  for (let i = 0; i < 13 * 360; i++) pts.push({ lat: 39.9 + i * 0.00012 + Math.sin(i / 7) * 0.0003, lon: -83 + Math.cos(i / 5) * 0.0006, t: now - (13 * 3600 - i * 10) * 1000 });
  const fresh = G.freshPoints(pts, 12, now); const fit = G.fitTrail(fresh, 600, now);
  return { n: fit.length, spanH: +((fit.at(-1).t - fit[0].t) / 3600000).toFixed(1), recent: fit.filter((p) => p.t > now - 3600000).length };
});
check("friends see 12 hours of trail, fitted into 600 points (most detail in the last hour)", trail.n <= 600 && trail.spanH >= 11.8 && trail.recent >= 50, trail);

// 2. Two games in Columbus: one on the map (plain), one Hard.
const game = await P.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const Bk = await import("/src/lib/boards.ts"); const S = await import("/src/lib/city-squares.ts");
  const towns = await (await import("/src/lib/towns-overlay.ts")).loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH"); const grid = g.gridFor(town.geometry, 16);
  const make = async (hard) => { const b = await Bk.createBoard({ data: { kind: "squares" } }); await S.setupSquares({ data: { id: b.id, geoid: town.properties.geoid, city: "Columbus", state: "OH", zoom: 16, mode: "together", travel: "car", cards: false, hard, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) } }); return b.id; };
  const plain = await make(false); const hard = await make(true);
  const spots = (await S.loadSpots({ data: { id: plain } })).spots;
  return { plain, hard, spots };
});
const looks = Object.fromEntries((game.spots ?? []).filter((s) => s[1] === "ball").map((s) => [s[2], s[5]]));
check("ball fields carry their sport, a playground its own look", looks["Baseball field"] === "baseball" && looks.Hoops === "basketball" && looks["American football field"] === "football" && looks.Playground === "playground" && looks["Ball field"] === "field", looks);
check("other places stay as they were (no look)", game.spots.find((s) => s[1] === "library")?.length === 5, game.spots);

// 3. Tracking: playing → locations more often; squares found show on the map before they're sent.
await P.evaluate(async (id) => { (await import("/src/lib/squares-map.ts")).setSquaresOnMap(id); }, game.plain);
await P.reload(); await P.waitForTimeout(6000);
const playing = await P.evaluate(async () => { await (await import("/src/lib/squares-tracker.ts")).refreshSquareGames(true); return (await import("/src/lib/squares-map.ts")).useSquaresOnMap.getState().playing; });
check("in a game that's going: tracking is told to take locations more often", playing === true);
await nav.getByRole("button", { name: "Map" }).click(); await P.waitForTimeout(1200);

// 4. Game → Atlas keeps the filters: counties off and Visited stay that way.
for (let k = 0; k < 2; k++) { const on = await P.evaluate(() => window.__atlasMap.getLayoutProperty("county-fill", "visibility") ?? "visible"); if (on === "none") break; await P.getByRole("button", { name: /^Counties/ }).first().click(); await P.waitForTimeout(500); }
await P.getByRole("button", { name: "Visited", exact: true }).click(); await P.waitForTimeout(600);
const vis = () => P.evaluate(() => { const m = window.__atlasMap; const v = (id) => (m.getLayer(id) ? m.getLayoutProperty(id, "visibility") ?? "visible" : "missing"); return { counties: v("county-fill"), offers: v("offer-dots"), places: v("place-dots"), roads: v("route-line"), game: v("game-fill") }; });
const before = await vis();
await P.getByRole("button", { name: "Game map" }).click(); await P.waitForTimeout(2500);
const inGame = await vis();
check("game map hides the atlas", inGame.counties === "none" && inGame.places === "none" && inGame.game === "visible", inGame);
const spotLooks = await P.evaluate(() => { const m = window.__atlasMap; const f = m.getSource("game-spots").serialize().data.features; return { looks: f.map((x) => x.properties.look).sort(), images: ["spot-baseball", "spot-basketball", "spot-football", "spot-playground", "spot-field", "spot-library"].every((id) => m.hasImage(id)) }; });
check("game map: each sport and the playground get their own picture (drawn, no emoji)", JSON.stringify(spotLooks.looks) === '["baseball","basketball","field","football","library","playground"]' && spotLooks.images, spotLooks);
await P.screenshot({ path: "tests/browser/.run/b8/game-icons.png" });
// A square found by tracking lights up before it's sent.
const quick = await P.evaluate(async (id) => {
  const g = await import("/src/lib/city-grid.ts"); const S = await import("/src/lib/city-squares.ts"); const T = await import("/src/lib/squares-tracker.ts");
  const st = await S.squaresState({ data: { id } }); const G = st.game; const grid = { zoom: G.zoom, x0: G.x0, y0: G.y0, w: G.w, h: G.h, mask: g.maskFromText(G.mask), count: G.total };
  const n = g.squareAt(grid, 39.9612, -82.9988); const [lat, lon] = g.squareCenter(grid, n);
  const t0 = performance.now(); T.feedSquares([{ lat, lon, t: Date.now() }]);
  let ms = -1;
  for (let k = 0; k < 40; k++) { const f = window.__atlasMap.getSource("city-squares").serialize().data.features.find((x) => x.id === n); if (f?.properties.s === "filled") { ms = Math.round(performance.now() - t0); break; } await new Promise((r) => setTimeout(r, 50)); }
  const sentBefore = (await S.squaresState({ data: { id } })).firsts[st.me] ?? "";
  await new Promise((r) => setTimeout(r, 5000));
  const sentAfter = (await S.squaresState({ data: { id } })).firsts[st.me] ?? "";
  return { ms, sentBefore: g.unpackSquares(sentBefore).includes(n), sentAfter: g.unpackSquares(sentAfter).includes(n) };
}, game.plain);
check(`a square tracking finds lights up at once (${quick.ms} ms), before it's sent`, quick.ms >= 0 && quick.ms < 1000 && !quick.sentBefore, quick);
check("…and is sent within a few seconds (was 15)", quick.sentAfter, quick);

// 5. Back to the atlas: counties still off, Visited still on.
await P.getByRole("button", { name: "Back to the atlas map" }).click(); await P.waitForTimeout(800);
const after = await vis();
check("back on the atlas map the filters are as you left them (counties off, only visited)", after.counties === before.counties && after.counties === "none" && after.offers === before.offers && after.roads === before.roads && after.game === "none", { before, after });

// 6. Hard: standing still in a square counts after 20 s without any new location.
const dwell = await P.evaluate(async (id) => {
  const g = await import("/src/lib/city-grid.ts"); const S = await import("/src/lib/city-squares.ts"); const T = await import("/src/lib/squares-tracker.ts");
  const st = await S.squaresState({ data: { id } }); const G = st.game; const grid = { zoom: G.zoom, x0: G.x0, y0: G.y0, w: G.w, h: G.h, mask: g.maskFromText(G.mask), count: G.total };
  const n = g.squareAt(grid, 39.97, -83.0); const [lat, lon] = g.squareCenter(grid, n);
  const pend = () => T.squaresTrackerState().find((x) => x.id === id)?.pending ?? 0;
  const p0 = pend(); T.feedSquares([{ lat, lon, t: Date.now() }]);
  const p1 = pend(); await new Promise((r) => setTimeout(r, 21500));
  return { p0, p1, p2: pend() };
}, game.hard);
check("Hard: standing still 20 s counts the square with no new location coming in", dwell.p1 === dwell.p0 && dwell.p2 === dwell.p0 + 1, dwell);

// 7. Paused: the Game button says so, the game map says so, and Carry on works.
await P.evaluate(async (id) => { const S = await import("/src/lib/city-squares.ts"); await S.pauseSquares({ data: { id, on: true } }); (await import("/src/lib/squares-map.ts")).squaresChanged(); }, game.plain);
await P.waitForTimeout(1500);
check("paused: the Game button says Paused", (await P.getByRole("button", { name: "Game map (the game is paused)" }).count()) === 1);
await P.getByRole("button", { name: "Game map (the game is paused)" }).click(); await P.waitForTimeout(1500);
check("game map: 'The game is paused' over it", await P.getByText("The game is paused").isVisible());
await P.screenshot({ path: "tests/browser/.run/b8/paused.png" });
await P.getByRole("button", { name: "Carry on" }).click(); await P.waitForTimeout(2000);
const resumed = await P.evaluate(async (id) => (await (await import("/src/lib/city-squares.ts")).squaresState({ data: { id } })).paused, game.plain);
check("Carry on: the game goes on and the notice goes", resumed === null && (await P.getByText("The game is paused").count()) === 0, resumed);
await P.getByRole("button", { name: "Back to the atlas map" }).click(); await P.waitForTimeout(600);

// 8. Faces row: labels not cut off.
const row = await P.evaluate(() => { const r = document.querySelector('[aria-label="Friends"]'); const b = r.getBoundingClientRect().bottom; return { b, labels: [...r.querySelectorAll("button > span:last-child")].map((s) => s.getBoundingClientRect().bottom), scroll: r.scrollHeight - r.clientHeight }; });
check("bottom buttons: labels fit (nothing cut off)", row.labels.every((x) => x <= row.b + 0.5) && row.scroll === 0, row);

// 9. Camera button whole on every tab (Chats and Boards used to cover its top).
const camTop = async () => P.evaluate(() => { const cams = [...document.querySelectorAll('button[aria-label="Take a picture to send"]')]; const vis = cams.map((c) => c.getBoundingClientRect()).filter((r) => r.width); const r = vis[0]; const el = document.elementFromPoint(r.left + r.width / 2, r.top + 3); return { hit: !!el?.closest('button[aria-label="Take a picture to send"]'), w: r.width, h: r.height }; });
const tabs = {};
for (const t of ["Map", "Chats", "Boards", "You"]) { await nav.getByRole("button", { name: new RegExp("^" + t) }).click(); await P.waitForTimeout(900); tabs[t] = await camTop(); }
check("camera button whole on Map, Chats, Boards and You", Object.values(tabs).every((x) => x.hit && x.w === 56 && x.h === 56), tabs);
await P.screenshot({ path: "tests/browser/.run/b8/you-tab.png" });

// 10. Delete the game's board: the Game button goes at once.
await nav.getByRole("button", { name: "Map" }).click(); await P.waitForTimeout(800);
check("Game button there before", (await P.getByRole("button", { name: "Game map" }).count()) === 1);
await P.evaluate(async (id) => { const S = await import("/src/lib/squares-map.ts"); }, game.plain);
await nav.getByRole("button", { name: "Boards" }).click(); await P.waitForTimeout(1500);
const BD = P.getByRole("dialog", { name: "Boards" });
await BD.getByRole("button", { name: /Columbus/ }).first().click(); await P.waitForTimeout(1500);
await BD.getByRole("button", { name: "Delete this board" }).click();
await BD.getByRole("button", { name: "Delete for everyone" }).click(); await P.waitForTimeout(1500);
await nav.getByRole("button", { name: "Map" }).click(); await P.waitForTimeout(1200);
check("deleted the board: no Game button, no reload needed", (await P.getByRole("button", { name: /Game map/ }).count()) === 0);

// 11. State categories: no box of their own to scroll.
await nav.getByRole("button", { name: "You" }).click(); await P.waitForTimeout(800);
await P.locator("button[aria-pressed]", { hasText: /^Add$/ }).first().click(); await P.waitForTimeout(800);
await P.locator("[data-scroller]").getByText("Ohio", { exact: true }).first().click().catch(() => {}); await P.waitForTimeout(1500);
const cats = await P.evaluate(() => { const b = [...document.querySelectorAll("[data-scroller] button")].find((x) => x.textContent.trim() === "Counties"); const grid = b?.parentElement; return grid ? { overflow: getComputedStyle(grid).overflowY, max: getComputedStyle(grid).maxHeight, n: grid.children.length } : null; });
check("state categories: all in the menu's own scroll, no box inside it", cats && cats.overflow === "visible" && cats.max === "none" && cats.n > 4, cats);
await P.screenshot({ path: "tests/browser/.run/b8/cats.png" });

// 12. Camera: two quick taps on the picture flip front ⇄ back.
await nav.getByRole("button", { name: "Map" }).click(); await P.waitForTimeout(600);
await nav.getByRole("button", { name: "Take a picture to send" }).click();
await P.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Take the picture"); return b && !b.disabled; }, null, { timeout: 15000 }).catch(() => {});
const tf = () => P.evaluate(() => document.querySelector('[aria-label="Camera"] video')?.style.transform ?? "");
const tap2 = (gap) => P.evaluate(async (gap) => {
  const box = document.querySelector('[aria-label="Camera"] video').parentElement;
  const fire = (type, x, y) => box.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: y, bubbles: true, pointerType: "touch", isPrimary: true }));
  fire("pointerdown", 200, 400); await new Promise((r) => setTimeout(r, 60)); fire("pointerup", 200, 400);
  await new Promise((r) => setTimeout(r, gap));
  fire("pointerdown", 204, 402); await new Promise((r) => setTimeout(r, 60)); fire("pointerup", 204, 402);
}, gap);
const t0 = await tf();
await tap2(600); await P.waitForTimeout(1500);
const slow = await tf();
await tap2(150); await P.waitForTimeout(2500);
const flipped = await tf();
check("two slow taps: no flip", slow === t0, { t0, slow });
check("double tap: flips to the selfie camera (mirrored)", flipped.includes("-1") && !t0.includes("-1"), { t0, flipped });
await tap2(150); await P.waitForTimeout(2500);
check("double tap again: back camera", !(await tf()).includes("-1"), await tf());

check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close(); overpass.close();
