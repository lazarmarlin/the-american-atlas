// The Long Road: from Nancy's truck stop in Hollow Creek, pick a deck, drive the map (stops settle, gas and the
// clock move), an encounter opens a game of Sightings and its result comes back to the road; the album opens.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const SHOTS = "tests/browser/.run/sc";
for (const width of [390, 320]) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1")); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:8080/?hollowcreek=1"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lr" }) }), `lr${width}-${Date.now()}@test.dev`);
  await page.evaluate(() => (localStorage.setItem("hunt-delivery-day", new Date().toDateString()), localStorage.setItem("hunt-hollow-creek", "1"), localStorage.removeItem("long-road-run"), localStorage.removeItem("road-no-wait")));
  await page.goto("http://127.0.0.1:8080/?hollowcreek=1"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
  const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
  await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(`(${hunt})()?.click()`);
  await page.getByRole("button", { name: "Into town" }).waitFor({ timeout: 30000 }).catch(() => {});
  await page.getByRole("button", { name: "Into town" }).click(); await page.waitForTimeout(1200);
  const town = page.getByRole("dialog", { name: "Hollow Creek" });
  await town.getByRole("button", { name: /^Truck stop\./ }).click(); await page.waitForTimeout(600);
  await town.getByRole("button", { name: /^The Long Road/ }).click(); await page.waitForTimeout(900);
  await page.getByRole("button", { name: /Play from home instead/ }).click(); await page.waitForTimeout(1200);
  const road = page.getByRole("dialog", { name: "The Long Road" });
  check(`${width}px the road opens from the truck stop`, await road.isVisible());
  await page.screenshot({ path: `${SHOTS}/lr-${width}-start.png` });
  check(`${width}px the Tracker is the open style`, await road.getByRole("button", { name: /^The Tracker/ }).getAttribute("aria-pressed") === "true");
  check(`${width}px the other styles are locked`, await road.getByRole("button", { name: /^The Night Owl/ }).isDisabled());
  await road.getByRole("button", { name: "Hit the road" }).click(); await page.waitForTimeout(800);
  await road.getByRole("button", { name: /Read the ground/ }).click(); await page.waitForTimeout(300);
  const fog = await road.getByRole("button", { name: "A stop you can’t see yet" }).count();
  check(`${width}px Read the Ground shows the whole leg`, fog === 0, fog);
  check(`${width}px every leg has a trailhead`, await page.evaluate(() => JSON.parse(localStorage.getItem("long-road-run")).legs.every((l) => l.stops.filter((s) => s.kind === "trailhead").length === 1)));
  // A snack at the trailhead: Bigfoot's trust goes up, and stays for the next trip.
  const trust = await page.evaluate(async () => {
    const m = await import("/src/lib/long-road/road.ts");
    let run = JSON.parse(localStorage.getItem("long-road-run"));
    const th = run.legs[0].stops.find((s) => s.kind === "trailhead");
    run = { ...run, at: th.id, visited: [th.id] };
    const r = m.settle(run, 0);
    m.saveRun({ ...r.run, at: null, visited: [] });
    return [r.run.trust, Number(localStorage.getItem("long-road-trust"))];
  });
  check(`${width}px a snack earns Bigfoot's trust, kept between trips`, trust[0] === 1 && trust[1] >= 1, trust);
  await road.getByRole("button", { name: "Back to Hollow Creek" }).click(); await page.waitForTimeout(300);
  await town.getByRole("button", { name: /^The Long Road/ }).click(); await page.waitForTimeout(900);
  await page.getByRole("button", { name: /Play from home instead/ }).click(); await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/lr-${width}-map.png` });
  const wide = await page.evaluate((w) => [...document.querySelectorAll('[role="dialog"][aria-label="The Long Road"] button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); }).map((b) => b.getAttribute("aria-label") || b.textContent).slice(0, 5), width);
  check(`${width}px map: nothing off the side`, !wide.length, wide);

  // Drive until an encounter, settling whatever comes up (strange events and shops ask first).
  let met = false;
  for (let step = 0; step < 8 && !met; step++) {
    const next = road.getByRole("button", { name: /you can go here/ }).first();
    if (!(await next.count())) break;
    const run0 = await page.evaluate(() => JSON.parse(localStorage.getItem("long-road-run")));
    await next.click(); await page.waitForTimeout(200);
    await road.getByRole("button", { name: /^Drive there/ }).click(); await page.waitForTimeout(500);
    const run1 = await page.evaluate(() => JSON.parse(localStorage.getItem("long-road-run")));
    if (step === 0) check(`${width}px driving uses gas and moves the clock`, run1.gas === run0.gas - 1 && run1.clock === run0.clock + 1 && run1.visited.length === 1, { g0: run0.gas, g1: run1.gas, c0: run0.clock, c1: run1.clock });
    if (step === 0) check(`${width}px from home, the next stop is 8 hours off`, run1.nextAt - Date.now() > 7.9 * 3600_000, run1.nextAt);
    // The rest of this test drives on without waiting.
    if (step === 0) await page.evaluate(() => localStorage.setItem("road-no-wait", "1"));
    if (run1.pending) {
      met = true;
      await page.screenshot({ path: `${SHOTS}/lr-${width}-encounter.png` });
      await road.getByRole("button", { name: /^(Start the stakeout|Face it)/ }).click(); await page.waitForTimeout(2500);
      check(`${width}px the encounter is a game of Sightings`, await page.getByRole("dialog", { name: "Sightings table" }).isVisible());
      check(`${width}px a road game doesn't replace your saved solo game`, (await page.evaluate(() => localStorage.getItem("sightings-solo"))) === null);
      // Concede: the result comes back to the road.
      await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(800);
      const still = await page.evaluate(() => JSON.parse(localStorage.getItem("long-road-run")).pending);
      check(`${width}px leaving mid-game keeps the encounter waiting`, !!still);
    } else {
      // A strange event or a shop: answer it.
      const pickOne = road.getByRole("button", { name: /^(Leave him a snack|Give her a ride|Drive on|Photograph it anyway|Check the field|Sell him a roll|No thanks|Turn it up|Turn it off|Change it yourself|Flag down)/ }).first();
      if (await pickOne.count()) await pickOne.click();
      const carry = road.getByRole("button", { name: "Carry on" });
      if (await carry.count()) await carry.click();
      await page.waitForTimeout(300);
    }
  }
  check(`${width}px reached an encounter`, met);
  // Settle it as a win from the road's side, the way the match would.
  await page.evaluate(async () => {
    const m = await import("/src/lib/long-road/road.ts");
    const run = JSON.parse(localStorage.getItem("long-road-run"));
    const r = m.finishEncounter(run, true, { players: [{ ev: { photo: 1, footprint: 1, witness: 1 }, proof: 3 }, {}] });
    localStorage.setItem("long-road-run", JSON.stringify(r.run));
  });
  await road.getByRole("button", { name: "Back to Hollow Creek" }).click(); await page.waitForTimeout(400);
  await town.getByRole("button", { name: /^The Long Road/ }).click(); await page.waitForTimeout(900);
  await page.getByRole("button", { name: /Play from home instead/ }).click(); await page.waitForTimeout(1200);
  await road.getByRole("button", { name: /^Album 1/ }).click(); await page.waitForTimeout(1200);
  check(`${width}px the album has the photo`, await page.getByRole("dialog", { name: "Your album" }).getByRole("figure").count() === 1);
  await page.screenshot({ path: `${SHOTS}/lr-${width}-album.png` });
  check(`${width}px no page errors`, !errs.length, errs);
  await ctx.close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
