import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 700)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const ft = (feet, north = true) => feet / 364000 * (north ? 1 : 1 / Math.cos(HOME.lat * Math.PI / 180));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation", "camera"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo|nominatim/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Lazar Tester" }) }), `lv2-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
const call = (fn, data) => page.evaluate(async ([fn, data]) => { try { const m = await import("/src/lib/hunt.ts"); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [fn, data]);
// 1. Gating (pure).
const gate = await page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts"); const st = await import("/src/lib/hunt-states.ts");
  const leg = c.CREATURES.find((x) => x.tier === "legendary" && x.point && x.when === "any" && !x.months?.length);
  const spots = [["osm:n1", "woods", "Legend spot", leg.point[0] + 0.001, leg.point[1]]];
  let low = 0, high = 0;
  for (let w = 0; w < 3000; w++) { const t = c.windowOf(Date.now()) + w; if (c.spawnsFor(spots, t, st.huntStateOf, undefined, false, 1).some((s) => s.creature.tier === "legendary")) low++; if (c.spawnsFor(spots, t, st.huntStateOf, undefined, false, 5).some((s) => s.creature.tier === "legendary")) high++; }
  return { low, high, name: leg.name };
});
check("legendaries never turn up below level 5, do at 5", gate.low === 0 && gate.high > 0, gate);
// 2. A real catch (no gear needed), then XP from the server.
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const spots = []; for (let i = 0; i < 80; i++) spots.push([`osm:n${200000 + i}`, ["woods", "park", "water", "high"][i % 4], `Spot ${i}`, +(HOME.lat + ft(40 + (i % 8) * 30)).toFixed(5), +(HOME.lon + ft((i % 10) * 30, false)).toFixed(5)]);
await call("devHuntSpots", { tile, spots, supplies: [] });
const plan = await page.evaluate(async ([spots]) => {
  const c = await import("/src/lib/cryptids.ts"); const s = await import("/src/lib/hunt-states.ts"); const g = await import("/src/lib/hunt-supplies.ts");
  return c.spawnsFor(spots, c.windowOf(Date.now()), s.huntStateOf, undefined, false, 1).filter((x) => !g.gearFor(x.creature).length && !x.creature.sacred).map((x) => ({ spot: x.spot, kind: x.creature.id, tier: x.creature.tier }));
}, [spots]);
check("a creature needing no gear is out here", plan.length > 0, plan.length);
const p0 = plan[0];
const caught = await call("catchCryptid", { spot: p0.spot[0], tile, lat: p0.spot[3], lon: p0.spot[4], accuracy: 5 });
check("caught it", caught.ok?.kind === p0.kind, caught);
const lv = await call("huntLevel");
const want = { common: 10, regional: 30, legendary: 150 }[p0.tier] + 50 + 5;
check(`server XP: catch + first of kind + a day's streak = ${want}`, lv.ok?.xp === want && lv.ok.parts.streak === 5 && lv.ok.rank === "Greenhorn", lv);
const clear = await call("awardXp", { source: "clear", ref: caught.ok?.id });
const clear2 = await call("awardXp", { source: "clear", ref: caught.ok?.id });
check("a clear photo: +15, once", clear.ok?.xp === want + 15 && clear2.ok?.xp === want + 15, { clear, clear2 });
const notMine = await call("awardXp", { source: "clear", ref: "cs-nope" });
check("someone else's photo: refused", /isn't one of your catches/.test(notMine.err ?? ""), notMine);
const tipWrong = await call("awardXp", { source: "tip", ref: "2026-11-29", specimen: caught.ok?.id, kind: "bigfoot-wrong" });
const tip = await call("awardXp", { source: "tip", ref: "2026-11-29", specimen: caught.ok?.id, kind: p0.kind });
check("the paper's tip: only for the creature it named; +40", /isn't the creature/.test(tipWrong.err ?? "") && tip.ok?.xp === want + 15 + 40, { tipWrong, tip });
let last; for (let i = 0; i < 12; i++) last = await call("awardXp", { source: "sighting", ref: `cam:${i}` });
check("trail cam sightings: +5 each, 10 a day", last.ok?.xp === want + 15 + 40 + 50, last);
const board = await call("huntBoard");
check("leaderboard: you, with level, rank and catches", board.ok?.length === 1 && board.ok[0].me && board.ok[0].catches === 1 && board.ok[0].rank === "Greenhorn", board);
// 3. UI: badge with rank, level sheet, leaderboard.
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await page.getByRole("button", { name: /^Journal/ }).first().click({ timeout: 2500 }).catch(() => {});
const badge = page.getByRole("button", { name: /^Level \d+, Greenhorn$/ });
check("hunt card badge: level and rank", (await badge.count()) === 1);
await badge.click(); await page.waitForTimeout(600);
const sheet = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Your level"]')?.innerText);
check("level sheet: rank, capacity, gates, coming up, XP breakdown", /Greenhorn/.test(sheet) && /5 trail cams out/.test(sheet) && /Legendaries turn up from level 5/.test(sheet) && /COMING UP/i.test(sheet) && /Level 3:.*passing through/i.test(sheet) && /\(50\)/.test(sheet), sheet);
await page.screenshot({ path: "tests/browser/.run/cam/level-sheet.png" });
await page.getByRole("button", { name: /Leaderboard/ }).click(); await page.waitForTimeout(1500);
const lb = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Friends leaderboard"]')?.innerText);
check("leaderboard screen", /Lazar Tester \(you\)/.test(lb) && /Greenhorn · 1 catch/.test(lb), lb);
await page.screenshot({ path: "tests/browser/.run/cam/leaderboard.png" });
// 4. Camera looks and frames at level 12.
await page.evaluate(async () => {
  localStorage.setItem("hunt-level", "12");
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const { CryptidCamera } = await import("/src/components/cryptid-camera.tsx"); const { creatureById } = await import("/src/lib/cryptids.ts");
  const el = document.createElement("div"); document.body.appendChild(el);
  createRoot(el).render(React.createElement(CryptidCamera, { creature: creatureById.get("bigfoot"), onClose() {}, onFled() {}, onSnap: async () => true }));
});
await page.waitForTimeout(3000);
const looks = []; for (let i = 0; i < 4; i++) { looks.push((await page.getByRole("button", { name: "Camera look" }).innerText()).trim()); await page.getByRole("button", { name: "Camera look" }).click(); await page.waitForTimeout(400); if (i === 3) await page.screenshot({ path: "tests/browser/.run/cam/look-infrared.png" }); }
const frames = []; for (let i = 0; i < 4; i++) { frames.push((await page.getByRole("button", { name: "Photo frame" }).innerText()).trim()); await page.getByRole("button", { name: "Photo frame" }).click(); await page.waitForTimeout(200); }
check("level 12: all four looks and frames", looks.join("|").includes("VHS") && looks.join("|").includes("Infrared") && frames.join("|").includes("Evidence tag"), { looks, frames });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
