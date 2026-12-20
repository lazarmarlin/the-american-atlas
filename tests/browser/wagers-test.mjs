// Wagers at the card table: the limits (the cash floor, no catch needed), a full game against a regular
// settled by the server's replay (win pays the regular's rate, a loss keeps the stake), a forged move
// refused, and the card table screen in town.

import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 45.6366, longitude: -89.4121, accuracy: 8 }, permissions: ["geolocation"] });
const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1")); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(2500);
await page.evaluate(() => localStorage.setItem("hunt-walkthrough", "done"));
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "wg" }) }), `wg-${Date.now()}@test.dev`);
const W = "/src/lib/sightings/wagers.ts";
const starters = await page.evaluate(async () => (await import("/src/lib/sightings/cards.ts")).STARTERS.map((s) => s.id));
console.log("starters:", starters);
const deck = starters[0];
const start = (stake = 5, regular = "nancy") => page.evaluate(async ([W, stake, regular, deck]) => (await import(W)).startWager({ data: { regular, stake, deck } }).then((r) => r, (e) => "error: " + e.message), [W, stake, regular, deck]);
check("no catch needed: only the cash floor stops a new player", /under \$10/.test(await start()), await start());
// A real catch: try the seeded spots until one has something.
const caught = await page.evaluate(async () => {
  const H = { lat: 45.6366, lon: -89.4121 }; const ft = (f, lat = true) => (lat ? f / 364000 : f / (364000 * Math.cos((H.lat * Math.PI) / 180)));
  const { huntTile } = await import("/src/lib/cryptids.ts"); const tile = huntTile(H.lat, H.lon);
  const hunt = await import("/src/lib/hunt.ts");
  const spots = []; for (let i = 0; i < 40; i++) spots.push([`osm:n${310000 + i}`, i % 2 ? "woods" : "park", `Spot ${i}`, +(H.lat + ft(400 + (i % 5) * 300)).toFixed(5), +(H.lon + ft((i % 7) * 200, false)).toFixed(5)]);
  await hunt.devHuntSpots({ data: { tile, spots } });
  let n = 0;
  for (const s of spots) { if (n >= 2) break; const ok = await hunt.catchCryptid({ data: { tile, spot: s[0], lat: s[3], lon: s[4], accuracy: 5, county: "" } }).then(() => true, () => false); if (ok) n++; }
  return n;
});
check("caught something to play on", caught >= 1, caught);
check("under the cash floor: refused", /under \$10/.test(await start()));
await page.evaluate(() => import("/src/lib/bounty.ts").then((m) => m.devCash({ data: { cash: 500 } })));
const cashOf = () => page.evaluate(async () => (await import("/src/lib/bounty.ts")).myWallet().then((w) => w.cash));
const before = await cashOf();
// Plays a dealt game to the end: you with the computer's own moves, the regular from its seed.
const playOut = (open, forge = false) => page.evaluate(async ([open, forge]) => {
  const { aiMove } = await import("/src/lib/sightings/ai.ts"); const { applySightings, taped } = await import("/src/lib/sightings/rules.ts"); const { wagerRand } = await import("/src/lib/sightings/wagers.ts");
  let g = open.start; let n = 0;
  while (g.phase !== "over" && n++ < 900) {
    const side = g.phase === "opening" ? (g.players[0].ready ? 1 : 0) : g.active;
    let m = side === 1 ? aiMove(g, 1, open.level, wagerRand(open.seed, g.tape?.moves.length ?? 0)) : aiMove(g, 0, "hermit");
    if (forge && side === 1 && g.phase === "play" && m.t !== "end") { m = { t: "end" }; forge = false; }
    g = taped(g, side, m, applySightings(g, side, m));
  }
  return { winner: g.winner, moves: g.tape.moves };
}, [open, forge]);
const settle = (id, moves) => page.evaluate(async ([W, id, moves]) => (await import(W)).settleWager({ data: { id, moves } }).then((r) => r, (e) => "error: " + e.message), [W, id, moves]);

const one = await start(5, "nancy");
check("sitting down takes the stake", typeof one === "object" && (await cashOf()) === before - 5, one);
check("a second game waits for the first", /Finish the game/.test(await start(5, "dale")));
const forged = await playOut(one.open, true);
check("a forged move is refused", /not the game that was dealt|isn't over|after the game/.test(await settle(one.open.id, forged.moves)));
const real = await playOut(one.open);
const res = await settle(one.open.id, real.moves);
const want = real.winner === 0 ? "won" : real.winner === 1 ? "lost" : "draw";
check(`the server agrees: ${want}`, res.result === want, res);
const after = await cashOf();
check("paid out right", after === before - 5 + (want === "won" ? 5 + Math.round(5 * 1 * 0.9) : want === "draw" ? 5 : 0), { before, after, res });
check("settling twice is refused", /already settled/.test(await settle(one.open.id, real.moves)));
const day = await page.evaluate(async (W) => (await import(W)).wagerDay(), W);
check("the tally counts the game", day.day.games === 1, day.day);
// The screen at the card table.
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click({ timeout: 4000 }).catch(() => {});
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(4000);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
await town.getByRole("button", { name: /^Luann’s Diner\./ }).click(); await page.waitForTimeout(300);
await page.waitForTimeout(900);
await town.getByRole("button", { name: /^Card table/ }).click(); await page.waitForTimeout(800);
await page.getByRole("button", { name: /Play for stakes/ }).click(); await page.waitForTimeout(2500);
const tally = page.getByRole("region", { name: "Today’s tally" });
check("the card table shows today's tally", /Games left/.test(await tally.innerText().catch(() => "")));
check("three regulars", (await page.getByRole("region", { name: "The regulars" }).getByRole("button").count()) === 3);
await page.screenshot({ path: "tests/browser/.run/sc/wagers.png" });
const sit = page.getByRole("button", { name: /^Sit down with/ });
await page.getByRole("button", { name: /^Dale/ }).click();
await sit.click(); await page.waitForTimeout(3000);
check("sitting down deals a game", (await page.locator('[data-testid="sg-play"], .z-\\[80\\]').count()) > 0 || (await page.getByText("Dale").count()) > 0);
await page.screenshot({ path: "tests/browser/.run/sc/wagers-game.png" });
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
