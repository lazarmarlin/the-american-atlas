// The darkroom's full process by hand: focus the enlarger with the knob, pick the test strip's band,
// expose for that long, drag the paper into the developer and rock it, stop, fix, wash it under the
// tap by swiping, and hang it to dry; then the darkroom says how the develop went.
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
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const S = "tests/browser/.run/sc/dk-";
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(2500);
await page.evaluate(() => localStorage.setItem("hunt-walkthrough", "done"));
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Dee" }) }), `dk-${Date.now()}@test.dev`);
// A roll to develop: a catch with a photo (a picture from the town's art).
await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const sp = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat, lon, county: "Oneida" } });
  const img = new Image(); img.src = "/hollow-creek/terry.webp"; await img.decode();
  const c = document.createElement("canvas"); c.width = 640; c.height = 480; c.getContext("2d").drawImage(img, 0, 0, 640, 480);
  await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg", 0.8), clear: false, odds: 10, at: Date.now() });
}, [H.lat, H.lon]);
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click({ timeout: 4000 }).catch(() => {});
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(6000);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
const st = town.getByRole("button", { name: /^Your station\./ }).first();
if ((await st.getAttribute("aria-pressed")) !== "true") await st.click();
await page.waitForTimeout(300);
await town.getByRole("button", { name: /^(Go inside|Open)$/ }).click(); await page.waitForTimeout(2500);
await town.getByRole("button", { name: /^The darkroom/ }).first().click(); await page.waitForTimeout(3000);
await page.getByRole("list", { name: "Your rolls" }).locator("button").first().click(); await page.waitForTimeout(600);
await page.getByRole("group", { name: "How to develop it" }).getByRole("button", { name: /The full process/ }).click(); await page.waitForTimeout(400);
// 1. Focus: drag the knob across; the loupe sharpens somewhere along the way.
await page.screenshot({ path: S + "1-focus.png" });
const knob = page.getByRole("slider", { name: "Focus knob" });
check("a focus knob", (await knob.count()) === 1);
const kb = await knob.boundingBox();
await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2); await page.mouse.down();
await page.mouse.move(kb.x + kb.width / 2 + 60, kb.y + kb.height / 2, { steps: 8 }); await page.mouse.up();
const v1 = Number(await knob.getAttribute("aria-valuenow"));
check("dragging the knob turns it", Number.isFinite(v1), v1);
await knob.focus(); for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
await page.getByRole("button", { name: "That’s sharp" }).click(); await page.waitForTimeout(300);
// 2. Test strip.
await page.screenshot({ path: S + "2-strip.png" });
check("a test strip with five bands", (await page.getByRole("button", { name: /^\d seconds$/ }).count()) === 5);
await page.getByRole("button", { name: "4 seconds" }).click(); await page.waitForTimeout(300);
// 3. Expose: hold the lamp for 4 seconds.
const lamp = page.getByRole("button", { name: /Hold to switch the lamp on/ });
const lb = await lamp.boundingBox(); await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2); await page.mouse.down();
await page.waitForTimeout(2000); await page.screenshot({ path: S + "3-expose.png" }); await page.waitForTimeout(2000); await page.mouse.up(); await page.waitForTimeout(400);
// 4. Slide into the developer by dragging, rock, pull.
await page.screenshot({ path: S + "4-slide.png" });
const paper = page.getByText("drag me down");
const pb = await paper.boundingBox(); await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.down();
await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2 + 140, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(300);
check("dragged into the developer", (await page.getByRole("button", { name: "Rock the tray" }).count()) === 1);
for (let i = 0; i < 4; i++) { await page.getByRole("button", { name: "Rock the tray" }).click(); await page.waitForTimeout(900); }
await page.screenshot({ path: S + "5-develop.png" });
await page.waitForTimeout(500); await page.getByRole("button", { name: "Into the stop bath" }).click(); await page.waitForTimeout(400);
// 5. Fix.
await page.waitForTimeout(1200); await page.screenshot({ path: S + "6-fix.png" });
await page.getByRole("button", { name: "Out of the fixer" }).click(); await page.waitForTimeout(400);
// 6. Wash: swipe under the tap.
await page.screenshot({ path: S + "7-wash.png" });
const area = page.getByText("Wash it under the tap").locator("xpath=following-sibling::div[1]");
const ab = await area.boundingBox();
for (let k = 0; k < 8; k++) { await page.mouse.move(ab.x + 80, ab.y + 140); await page.mouse.down(); await page.mouse.move(ab.x + ab.width - 80, ab.y + 140, { steps: 6 }); await page.mouse.move(ab.x + 80, ab.y + 140, { steps: 6 }); await page.mouse.up(); }
await page.waitForTimeout(900);
await page.screenshot({ path: S + "7b-washed.png" });
// 7. Hang it up.
check("hung up to dry", (await page.getByRole("button", { name: "Take it down" }).count()) === 1);
await page.waitForTimeout(1600); await page.screenshot({ path: S + "8-dry.png" });
await page.getByRole("button", { name: "Take it down" }).click(); await page.waitForTimeout(4200);
const said = await page.getByRole("region", { name: "In the tray" }).getByRole("status").innerText().catch(() => "");
check("the darkroom says how it went", /Saved, just|a little better|as it was shot/.test(said), said);
await page.screenshot({ path: S + "9-done.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
