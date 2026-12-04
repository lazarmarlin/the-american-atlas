import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `trav-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(2500);
const out = await page.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts");
  const B = await import("/src/lib/boards.ts"); const S = await import("/src/lib/city-squares.ts"); const T = await import("/src/lib/squares-tracker.ts");
  const towns = await (await import("/src/lib/towns-overlay.ts")).loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH"); const grid = g.gridFor(town.geometry, 17);
  const base = { geoid: town.properties.geoid, city: "Columbus", state: "OH", zoom: 17, mode: "together", x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) };
  const ids = {};
  for (const travel of ["foot", "bike", "car"]) { const b = await B.createBoard({ data: { kind: "squares" } }); await S.setupSquares({ data: { id: b.id, ...base, travel } }); ids[travel] = b.id; }
  await T.refreshSquareGames(true);
  const count = () => Object.fromEntries(T.squaresTrackerState().map((s) => [Object.keys(ids).find((k) => ids[k] === s.id), s.mine + s.pending]));
  // A stretch at a given speed: 0.6 mi east along Broad St, fixes every 10 s.
  let t = Date.now() + 1000;
  const stretch = (lat, mph) => { const stepMi = (mph * 10) / 3600; const stepLon = stepMi / (69 * Math.cos((lat * Math.PI) / 180)); const n = Math.ceil(0.6 / stepMi); const f = []; for (let i = 0; i <= n; i++) f.push({ lat, lon: -83.02 + i * stepLon, t: (t += 10000) }); t += 300000; return f; };
  const res = {};
  T.feedSquares(stretch(39.9625, 3.5)); res.walk = count();          // walking
  T.feedSquares(stretch(39.975, 15)); res.cycle = count();          // cycling
  T.feedSquares(stretch(39.99, 35)); res.drive = count();           // driving
  const types = (await S.squaresState({ data: { id: ids.foot } })).game.travel;
  return { res, types };
});
console.log(JSON.stringify(out));
const { walk, cycle, drive } = out.res;
check("walking fills squares in every game", walk.foot > 0 && walk.bike > 0 && walk.car > 0, walk);
check("cycling (15 mph): bike and car games, not on-foot", cycle.foot === walk.foot && cycle.bike > walk.bike && cycle.car > walk.car, cycle);
check("driving (35 mph): only the car game", drive.foot === cycle.foot && drive.bike === cycle.bike && drive.car > cycle.car, drive);
check("the game knows it's on foot", out.types === "foot", out.types);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
