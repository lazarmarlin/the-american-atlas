import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
async function person(tag, init) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation", "camera"], geolocation: { latitude: 36.16, longitude: -86.78 } });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "cam" }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  await page.getByRole("button", { name: "Take a picture to send" }).click();
  return { page, errs };
}
const state = (page) => page.evaluate(() => {
  const v = document.querySelector('[role="dialog"][aria-label="Camera"] video');
  const shutter = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Take the picture");
  return { text: document.body.innerText.includes("Starting the camera"), opacity: v ? getComputedStyle(v).opacity : null, poster: v?.getAttribute("poster")?.slice(0, 15), w: v?.videoWidth, ready: shutter ? !shutter.disabled : false, error: [...document.querySelectorAll('[role="dialog"][aria-label="Camera"] p')].map((p) => p.textContent).join(" | ") };
});
// 1. Normal start.
let A = await person("cam1");
await A.page.waitForTimeout(300);
let s = await state(A.page);
check("no 'Starting the camera…' text, and no grey play-button poster while it starts", !s.text && s.poster?.startsWith("data:image/gif") && (s.ready || s.opacity === "0"), s);
await A.page.waitForTimeout(3000);
s = await state(A.page);
check("camera live: picture showing, shutter ready", s.ready && s.w > 0 && s.opacity === "1", s);
await A.page.screenshot({ path: "tests/browser/.run/fun/cam-live.png" });
await A.page.context().close();
// 2. The sharp ask hangs (as on some phones): falls back to a plain ask.
A = await person("cam2", () => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = (c) => (c?.video && typeof c.video === "object" && c.video.width ? new Promise(() => {}) : real(c));
});
await A.page.waitForTimeout(4000);
s = await state(A.page);
check("while it tries: black, no text, no error yet", !s.text && !s.error && s.opacity === "0", s);
await A.page.waitForTimeout(9000);
s = await state(A.page);
check("then the plainer ask works: live", s.ready && s.w > 0, s);
await A.page.context().close();
// 3. The camera never starts: a clear way out instead of a stuck screen.
A = await person("cam3", () => { navigator.mediaDevices.getUserMedia = () => new Promise(() => {}); });
await A.page.waitForTimeout(26500);
s = await state(A.page);
const P = A.page;
check("never starts: says so, with the phone's camera, try again and pick a photo", s.error.includes("didn't start") && (await P.getByRole("button", { name: "Use the phone's camera" }).count()) === 1 && (await P.getByRole("button", { name: "Try again" }).count()) === 1 && (await P.getByRole("button", { name: "Pick a photo" }).count()) >= 1 && !s.text, s);
check("the phone's camera button opens a capture picker", (await P.evaluate(() => document.querySelector('input[capture]')?.getAttribute("capture"))) === "environment");
await P.screenshot({ path: "tests/browser/.run/fun/cam-failed.png" });
check("no page errors", !A.errs.length, A.errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
