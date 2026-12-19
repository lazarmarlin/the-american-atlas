// The Long Road outside: plan a leg at the truck stop from the places around you, start it (the map shows
// the road and the gas), walk to the first stop (it takes a gallon), catch the stakeout's cryptid there
// (the stop's done), and the planner refuses when the Hunt hasn't seen around you yet.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 45.6366, longitude: -89.4121, accuracy: 8 }, permissions: ["geolocation"] });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(2500);
await page.evaluate(() => localStorage.setItem("hunt-walkthrough", "done"));
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "rd" }) }), `rd-${Date.now()}@test.dev`);
const H = { lat: 45.6366, lon: -89.4121 };
const spotsAt = (base) => { const ft = (f, lat = true) => (lat ? f / 364000 : f / (364000 * Math.cos((H.lat * Math.PI) / 180))); const out = []; for (let i = 0; i < 35; i++) out.push([`osm:n${base + i}`, ["woods", "park", "graves", "high", "library"][i % 5], `Spot ${i}`, +(H.lat + ft(400 + (i % 5) * 300)).toFixed(5), +(H.lon + ft((i % 7) * 200, false)).toFixed(5)]); return out; };
const spots = spotsAt(330000);
await page.evaluate(async (spots) => { const H = { lat: 45.6366, lon: -89.4121 }; const tile = (await import("/src/lib/cryptids.ts")).huntTile(H.lat, H.lon); await (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots } }); }, spots);
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
const openHunt = async () => {
  await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 4000 }).catch(() => {});
  await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(6000);
};
await openHunt();
const town = page.getByRole("dialog", { name: "Hollow Creek" });
await town.getByRole("button", { name: /^Truck stop\./ }).click(); await page.waitForTimeout(300);
await town.getByRole("button", { name: "Go inside" }).click(); await page.waitForTimeout(900);
await town.getByRole("button", { name: /^The Long Road/ }).click(); await page.waitForTimeout(800);
const planner = page.getByRole("dialog", { name: "Plan a leg" });
check("the truck stop opens the leg planner", await planner.isVisible());
const legList = planner.getByRole("list", { name: "Tonight’s leg" });
const n = await legList.locator("li").count();
check("a leg of real places: 2 to 6 stops", n >= 2 && n <= 6, n);
const items = await legList.locator("li").allInnerTexts();
check("it ends at a landmark", /Landmark/.test(items[items.length - 1] ?? ""), items);
check("it has a stakeout with something out", items.some((t) => /Stakeout · .+ is out/.test(t)), items);
await page.screenshot({ path: "tests/browser/.run/sc/road-plan.png" });
await planner.getByRole("radio", { name: /By car/ }).click();
check("by car starts with no free gas", /0 gallons in the tank/.test(await planner.getByRole("button", { name: /^Start the leg/ }).innerText()));
await planner.getByRole("radio", { name: /On foot/ }).click();
await planner.getByRole("button", { name: /^Start the leg/ }).click(); await page.waitForTimeout(2500);
check("starting heads out to the map", !(await town.isVisible()));
const strip = page.getByRole("region", { name: "Your Long Road leg" });
// (A first leg's county is new: a gallon more, once a day.)
const countyGallon = async () => ((await page.evaluate(() => JSON.parse(localStorage.getItem("road-outdoor-leg")))).log.some((l) => /new county/.test(l)) ? 1 : 0);
check("the map shows the leg and the gas", (await strip.isVisible()) && new RegExp(`${2 + (await countyGallon())} gallons`).test((await strip.getByLabel(/gallons of gas/).getAttribute("aria-label")) ?? ""));
await page.screenshot({ path: "tests/browser/.run/sc/road-map.png" });
const leg = await page.evaluate(() => JSON.parse(localStorage.getItem("road-outdoor-leg")));
const first = leg.stops[0];
// Walk there.
await ctx.setGeolocation({ latitude: first.lat, longitude: first.lon, accuracy: 5 }); await page.waitForTimeout(6000);
const after = await page.evaluate(() => JSON.parse(localStorage.getItem("road-outdoor-leg")));
check("getting to the first stop spends a gallon", !!after.stops[0].here && after.gas === 1 + Math.floor(after.miles / 0.5) + (await countyGallon()), { gas: after.gas, miles: after.miles, log: after.log });
check("…and says what's there", /1 of \d+|2 of \d+/.test(await strip.innerText()), await strip.innerText());
await page.screenshot({ path: "tests/browser/.run/sc/road-strip.png" });
const odd = page.getByRole("region", { name: "Something strange" });
if (await odd.count()) {
  const t = await odd.innerText();
  check("a strange event comes with what really happened", t.length > 80, t);
  await page.screenshot({ path: "tests/browser/.run/sc/road-strange.png" });
  await odd.getByRole("button", { name: "Keep going" }).click(); await page.waitForTimeout(300);
  check("…and keep going puts it away", !(await odd.count()));
} else console.log("(no strange event fit this stop and hour)");
if (first.kind === "stakeout") {
  // A game of Sightings first, if you like.
  const stake = strip.getByRole("button", { name: /Stake it out/ });
  check("at a stakeout: stake it out first", await stake.isVisible().catch(() => false));
  if (await stake.isVisible().catch(() => false)) {
    await stake.click(); await page.waitForTimeout(3000);
    check("…opens a game of Sightings", (await page.getByText(/opening hand/i).count()) > 0);
    await page.screenshot({ path: "tests/browser/.run/sc/road-stakeout.png" });
    await page.getByRole("button", { name: /^(Back|Close|Leave)/ }).first().click().catch(() => {});
    await page.keyboard.press("Escape").catch(() => {}); await page.waitForTimeout(800);
  }
  // Whatever it needs (the creature out depends on the hour): one of each piece of gear.
  await page.evaluate(async () => { const b = await import("/src/lib/bounty.ts"); await b.devCash({ data: { cash: 3000 } }); for (const g of ["binoculars", "night-vision", "thermal", "newspaper", "plaster-kit"]) await b.buyItem({ data: { item: `gear:${g}` } }).catch(() => {}); });
  const got = await page.evaluate(async (s) => { const { catchCryptid } = await import("/src/lib/hunt.ts"); return catchCryptid({ data: { tile: s.tile, spot: s.spot, lat: s.lat, lon: s.lon, accuracy: 5, county: "" } }).then((x) => x.kind, (e) => "error: " + e.message); }, first);
  check("the stakeout's cryptid can be caught", !/^error/.test(got), got);
  await openHunt(); await town.getByRole("button", { name: /Head out hunting/ }).click().catch(() => {}); await page.waitForTimeout(3000);
  const done = await page.evaluate(() => JSON.parse(localStorage.getItem("road-outdoor-leg")));
  check("the catch finishes the stakeout", !!done.stops[0].done, done.stops[0]);
  // Move on through the rest: the leg's done, and it counts toward your Hunt level.
  for (let i = 0; i < 6; i++) { const mv = page.getByRole("region", { name: "Your Long Road leg" }); const ok = await page.evaluate(() => { const l = JSON.parse(localStorage.getItem("road-outdoor-leg")); return !l.done; }); if (!ok) break; await page.evaluate(() => { const l = JSON.parse(localStorage.getItem("road-outdoor-leg")); const s = l.stops.find((x) => !x.done); s.done = Date.now(); if (l.stops.every((x) => x.done)) l.done = Date.now(); localStorage.setItem("road-outdoor-leg", JSON.stringify(l)); }); }
  await openHunt(); await town.getByRole("button", { name: /Head out hunting/ }).click().catch(() => {}); await page.waitForTimeout(4000);
  const fin = await page.evaluate(() => JSON.parse(localStorage.getItem("road-outdoor-leg")));
  check("a finished leg counts toward your Hunt level", fin.log.some((l) => /^Hunt XP: \+\d+/.test(l)), fin.log.slice(0, 3));
  await page.screenshot({ path: "tests/browser/.run/sc/spot-memory.png" });
  const mem = await page.getByLabel("This spot remembers you").innerText().catch(() => "");
  check("the spot remembers the catch", /You caught a here: .+/.test(mem), mem);
}
// Home: the darkroom develops the photo from the outing.
const sp = await page.evaluate(async () => {
  const { mySpecimens } = await import("/src/lib/hunt.ts"); const mine = await mySpecimens({ data: {} });
  const c = document.createElement("canvas"); c.width = 320; c.height = 240; const g = c.getContext("2d"); g.fillStyle = "#3a5a3a"; g.fillRect(0, 0, 320, 240); g.fillStyle = "#222"; g.fillRect(140, 80, 40, 100);
  await (await import("/src/lib/hunt-photos.ts")).saveHuntPhoto(mine[0].id, { url: c.toDataURL("image/jpeg"), clear: false, odds: 10, at: Date.now() });
  return mine[0]?.id;
});
await openHunt();
const st = town.getByRole("button", { name: /^Your station\./ }).first();
if ((await st.getAttribute("aria-pressed")) !== "true") await st.click();
await page.waitForTimeout(300);
await town.getByRole("button", { name: /^(Go inside|Open)$/ }).click(); await page.waitForTimeout(2500);
await town.getByRole("button", { name: /^The darkroom/ }).click(); await page.waitForTimeout(3000);
const rolls = page.getByRole("list", { name: "Your rolls" });
check("the darkroom has the outing's roll", (await rolls.locator("li").count()) >= 1, sp);
await rolls.locator("button").first().click(); await page.waitForTimeout(600);
const how = page.getByRole("group", { name: "How to develop it" });
check("three ways to develop it", (await how.getByRole("button").count()) === 3);
// The full process: focus, expose, develop, fix, wash.
await how.getByRole("button", { name: /The full process/ }).click(); await page.waitForTimeout(300);
await page.getByRole("button", { name: "That’s sharp" }).click(); await page.waitForTimeout(200);
const hold = page.getByRole("button", { name: "Hold to expose" });
const box = await hold.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(3000); await page.mouse.up(); await page.waitForTimeout(200);
await page.waitForTimeout(3700); await page.getByRole("button", { name: "Into the stop bath" }).click(); await page.waitForTimeout(200);
await page.waitForTimeout(1300); await page.getByRole("button", { name: "Out of the fixer" }).click(); await page.waitForTimeout(200);
await page.screenshot({ path: "tests/browser/.run/sc/darkroom-wash.png" });
for (let i = 0; i < 3; i++) { await page.getByRole("button", { name: "Rinse" }).click(); await page.waitForTimeout(150); }
await page.waitForTimeout(400);
check("it develops in the tray", /Developing/.test(await page.getByRole("region", { name: "In the tray" }).innerText()));
await page.screenshot({ path: "tests/browser/.run/sc/darkroom-developing.png" });
await page.waitForTimeout(3600);
const tray = await page.getByRole("region", { name: "In the tray" }).innerText();
const said = await page.getByRole("region", { name: "In the tray" }).getByRole("status").innerText().catch(() => "");
check("it says how the develop went", /Saved, just|a little better|as it was shot/.test(said), said);
const twice = await page.evaluate(async (id) => (await import("/src/lib/bounty.ts")).developPhoto({ data: { id, mode: "full", score: 1 } }).then(() => "ok", (e) => e.message), sp);
check("only once per photo", /Already developed/.test(twice), twice);
check("then it's up, with buyers to sell to", !/Developing…/.test(tray) && /Bureau|Courier|Sell|sell/i.test(tray), tray.slice(0, 200));
await page.screenshot({ path: "tests/browser/.run/sc/darkroom.png" });
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
