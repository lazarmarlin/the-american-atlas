// Developed prints carried down to the photo desk leave the darkroom: walking back, only what's still
// to develop is there. And a tall (portrait) print doesn't fill the screen at the bench.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const H = { lat: 45.6366, lon: -89.4121 };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, geolocation: { latitude: H.lat, longitude: H.lon, accuracy: 8 }, permissions: ["geolocation"] });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
// Lab catches (the test's) show up in your rolls.
await ctx.route(/_serverFn\//, (route) => {
  const u = route.request().url();
  const fn = Buffer.from((u.split("/_serverFn/")[1] || "").split("?")[0], "base64").toString();
  if (!/mySpecimens/.test(fn) || !u.includes("?")) return route.continue();
  const [base] = u.split("?");
  const payload = '{"t":{"t":10,"i":0,"p":{"k":["data","context"],"v":[{"t":10,"i":1,"p":{"k":["lab"],"v":[{"t":2,"s":2}]},"o":0},{"t":11,"i":2,"p":{"k":["bearerToken"],"v":[{"t":2,"s":1}]},"o":0}]},"o":0},"f":127,"m":[]}';
  return route.continue({ url: base + "?payload=" + encodeURIComponent(payload) });
});
const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1")); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const S = "tests/browser/.run/sc/dk-";
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(2500);
await page.evaluate(() => localStorage.setItem("hunt-walkthrough", "done"));
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Dee" }) }), `dk-${Date.now()}@test.dev`);
// A roll to develop: a catch with a photo (a picture from the town's art).
await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const img = new Image(); img.src = "/hollow-creek/terry.webp"; await img.decode();
  // Tall ones, as a phone held upright takes them.
  const c = document.createElement("canvas"); c.width = 480; c.height = 860; c.getContext("2d").drawImage(img, 0, 0, 480, 860);
  for (const kind of ["bigfoot", "mothman"]) {
    const sp = await catchCryptid({ data: { lab: true, kind, lat, lon, county: "Oneida" } });
    await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg", 0.8), clear: false, odds: 10, at: Date.now() });
  }
}, [H.lat, H.lon]);
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click({ timeout: 4000 }).catch(() => {});
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(6000);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
const st = town.getByRole("button", { name: /^Your station\./ }).first();
await st.click();
await page.waitForTimeout(300);
await page.waitForTimeout(2500);
await town.getByRole("button", { name: /^The darkroom/ }).first().click(); await page.waitForTimeout(3000);
const rolls = page.getByRole("list", { name: "Your rolls" });
check("two rolls to develop", (await rolls.locator("li").count()) === 2, await rolls.locator("li").count());
await rolls.locator("button").first().click(); await page.waitForTimeout(600);
// The full process, to the developer tray: it and the stop bath's way fit on screen.
const fits = () => page.evaluate(() => [...document.querySelectorAll(".dev-bench img")].filter((i) => getComputedStyle(i).position !== "absolute").every((i) => i.getBoundingClientRect().height <= innerHeight * 0.53));
await page.getByRole("button", { name: /^The full process/ }).click(); await page.waitForTimeout(500);
check("a tall print doesn't fill the screen (the enlarger)", await fits());
await page.getByRole("button", { name: "Back to the rolls" }).click(); await page.waitForTimeout(400);
await rolls.locator("button").first().click(); await page.waitForTimeout(600);
await page.getByRole("button", { name: /^Develop by eye/ }).click(); await page.waitForTimeout(800);
check("…nor in the tray", await fits());
await page.screenshot({ path: "/tmp/mdt/dk-tray.png" });
await page.screenshot({ path: "/tmp/mdt/dk-tall.png" });
await page.getByRole("button", { name: "Back to the rolls" }).click(); await page.waitForTimeout(400);
await rolls.locator("button").first().click(); await page.waitForTimeout(600);
await page.getByRole("button", { name: /^Quick develop/ }).click(); await page.waitForTimeout(4500);
await page.getByRole("button", { name: "Take it to the photo desk" }).click(); await page.waitForTimeout(2500);
check("the photo desk opens", await page.getByRole("dialog", { name: "The photo desk" }).isVisible());
// Back (swiping back): walk home to the darkroom.
await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(3000);
check("back in the darkroom", await page.getByRole("dialog", { name: "The darkroom" }).isVisible());
const left = await rolls.locator("li").allInnerTexts();
check("the developed print isn't in the darkroom any more", left.length === 1 && /A roll of film/.test(left[0] ?? ""), left);
// Opened again later: still gone.
await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(800);
await town.getByRole("button", { name: /^The darkroom/ }).first().click(); await page.waitForTimeout(3000);
check("opened again: still just the one", (await rolls.locator("li").count()) === 1, await rolls.locator("li").count());
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
