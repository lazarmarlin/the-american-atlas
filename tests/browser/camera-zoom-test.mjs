import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation", "camera"], geolocation: { latitude: 36.16, longitude: -86.78 } });
await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
const P = await ctx.newPage(); const errs = []; P.on("pageerror", (e) => errs.push(e.message));
await P.goto(BASE + "/"); await P.waitForTimeout(2500);
await P.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "zoe" }) }), `zoom-${stamp}@test.dev`);
await P.goto(BASE + "/"); await P.waitForTimeout(3500);
await P.getByRole("button", { name: "Skip" }).click().catch(() => {});

// The enhancement on its own: a dull, flat picture comes out with real blacks, whites and colour.
const unit = await P.evaluate(async () => {
  const { enhancePhoto } = await import("/src/lib/photo-enhance.ts");
  const stats = (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let lo = 255, hi = 0, sat = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; lo = Math.min(lo, y); hi = Math.max(hi, y); sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); n++; } return { lo, hi, sat: +(sat / n).toFixed(1) }; };
  const make = (w, h, paint) => { const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d"), w, h); return c; };
  // Dull: a grey-ish landscape between 70 and 170, weak colour.
  const dull = make(400, 300, (g, w, h) => { const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, "rgb(150,160,170)"); grad.addColorStop(1, "rgb(90,100,80)"); g.fillStyle = grad; g.fillRect(0, 0, w, h); g.fillStyle = "rgb(120,110,100)"; g.fillRect(150, 100, 100, 100); });
  const before = stats(dull); enhancePhoto(dull); const after = stats(dull);
  // Dark: a night-ish picture.
  const dark = make(400, 300, (g, w, h) => { g.fillStyle = "rgb(30,32,40)"; g.fillRect(0, 0, w, h); g.fillStyle = "rgb(90,80,60)"; g.fillRect(100, 80, 200, 140); });
  const darkBefore = stats(dark); enhancePhoto(dark); const darkAfter = stats(dark);
  // Already good: a full-range, colourful picture shouldn't be wrecked.
  const good = make(400, 300, (g, w, h) => { const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, "rgb(5,5,5)"); grad.addColorStop(0.5, "rgb(200,60,40)"); grad.addColorStop(1, "rgb(250,250,250)"); g.fillStyle = grad; g.fillRect(0, 0, w, h); });
  const goodBefore = stats(good); enhancePhoto(good); const goodAfter = stats(good);
  // Speed on a full-size picture.
  const big = make(1600, 900, (g, w, h) => { g.fillStyle = "rgb(120,130,140)"; g.fillRect(0, 0, w, h); });
  const t0 = performance.now(); enhancePhoto(big); const ms = Math.round(performance.now() - t0);
  return { before, after, darkBefore, darkAfter, goodBefore, goodAfter, ms };
});
console.log("  enhance:", JSON.stringify(unit));
check("dull picture: wider range and more colour", unit.after.hi - unit.after.lo > (unit.before.hi - unit.before.lo) * 1.15 && unit.after.sat > unit.before.sat * 1.1, unit);
check("dark picture: lifted", unit.darkAfter.hi > unit.darkBefore.hi + 20, unit);
check("good picture: blacks and whites kept, not blown out", unit.goodAfter.lo <= 12 && unit.goodAfter.hi >= 245, unit);
check("fast enough for a 1600 px picture (" + unit.ms + " ms here)", unit.ms < 1500, unit.ms);

await P.getByRole("button", { name: "Take a picture to send" }).click();
const CAM = P.getByRole("dialog", { name: "Camera" });
await P.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Take the picture"); return b && !b.disabled; }, null, { timeout: 15000 }).catch(() => {});
const tf = () => P.evaluate(() => document.querySelector('[aria-label="Camera"] video').style.transform);
check("zoom buttons 1× 2× 3×", (await CAM.getByRole("button", { name: /^Zoom [123]×$/ }).count()) === 3);
await CAM.getByRole("button", { name: "Zoom 2×" }).click(); await P.waitForTimeout(200);
check("2×: the picture zooms (this camera has no zoom of its own: a crop of the middle)", (await tf()) === "scale(2, 2)", await tf());
await P.screenshot({ path: "tests/browser/.run/fun/cam-zoom2.png" });
await CAM.getByRole("button", { name: "Zoom 1×" }).click(); await P.waitForTimeout(200);
// Two fingers spreading from 100 px apart to 250 px: 2.5×.
await P.evaluate(() => {
  const box = document.querySelector('[aria-label="Camera"] video').parentElement;
  const fire = (type, id, x) => box.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: 400, bubbles: true, pointerType: "touch", isPrimary: id === 1 }));
  fire("pointerdown", 1, 120); fire("pointerdown", 2, 220);
  for (let x = 230; x <= 370; x += 20) fire("pointermove", 2, x);
  fire("pointerup", 2, 370); fire("pointerup", 1, 120);
});
await P.waitForTimeout(200);
check("pinch: zooms with your fingers", (await tf()) === "scale(2.5, 2.5)" && (await CAM.getByText("2.5×").count()) === 1, await tf());
await CAM.getByRole("button", { name: "Zoom 1×" }).click();
check("preview looks like the made-better picture", (await P.evaluate(() => document.querySelector('[aria-label="Camera"] video').style.filter)).includes("saturate"));
await CAM.getByRole("button", { name: "Take the picture" }).click(); await P.waitForTimeout(1500);
const srcOn = await CAM.getByAltText("The picture you took").getAttribute("src");
await CAM.getByRole("button", { name: /Made to look its best/ }).click(); await P.waitForTimeout(300);
const srcOff = await CAM.getByAltText("The picture you took").getAttribute("src");
check("✨ off shows it as taken (a different picture)", srcOn !== srcOff && srcOn.length > 1000 && srcOff.length > 1000);
check("and that's remembered in settings", (await P.evaluate(async () => (await import("/src/lib/atlas-settings.ts")).useSettings.getState().enhancePhotos)) === false);
await P.screenshot({ path: "tests/browser/.run/fun/cam-raw.png" });
await CAM.getByRole("button", { name: /As taken/ }).click(); await P.waitForTimeout(300);
await P.screenshot({ path: "tests/browser/.run/fun/cam-fine.png" });
check("✨ back on", (await CAM.getByAltText("The picture you took").getAttribute("src")) === srcOn);
await CAM.getByRole("button", { name: "Retake" }).click(); await P.waitForTimeout(300);
await CAM.getByRole("button", { name: "Close the camera" }).click(); await P.waitForTimeout(400);
// Settings → Photos has the switch.
await P.evaluate(async () => (await import("/src/lib/atlas-settings.ts")).useSettings.getState().setEnhancePhotos(false));
await P.getByRole("button", { name: "Settings" }).first().click(); await P.waitForTimeout(800);
await P.getByRole("button", { name: /^Photos/ }).first().click(); await P.waitForTimeout(600);
const sw = P.locator('[role="switch"]', { hasText: "Make pictures look their best" });
await sw.first().waitFor({ timeout: 5000 }).catch(() => {});
check("Settings → Photos: 'Make pictures look their best' (off now)", (await sw.count()) >= 1 && (await sw.first().getAttribute("aria-checked").catch(() => null)) !== "true");
await sw.first().click(); await P.waitForTimeout(200);
check("switching it on there turns it back on", (await P.evaluate(async () => (await import("/src/lib/atlas-settings.ts")).useSettings.getState().enhancePhotos)) === true);
await P.screenshot({ path: "tests/browser/.run/fun/settings-photos.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
