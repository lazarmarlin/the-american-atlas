import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation", "camera"], geolocation: { latitude: 36.16, longitude: -86.78 } });
await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
const P = await ctx.newPage(); const errs = []; P.on("pageerror", (e) => errs.push(e.message));
await P.goto(BASE + "/"); await P.waitForTimeout(2500);
await P.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "zoe" }) }), `campro-${stamp}@test.dev`);
await P.goto(BASE + "/"); await P.waitForTimeout(3500);
await P.getByRole("button", { name: "Skip" }).click().catch(() => {});
// The camera's controls: tap to focus (a ring, and brightness beside it), hold to lock, a grid, a
// timer, the flash, and a full-size photo from the camera itself where it can.
const caps = await P.evaluate(async () => {
  const s = await navigator.mediaDevices.getUserMedia({ video: true });
  const t = s.getVideoTracks()[0];
  const c = t.getCapabilities();
  let photo = null;
  try { photo = await new ImageCapture(t).getPhotoCapabilities(); photo = { fill: photo.fillLightMode, w: photo.imageWidth }; } catch (e) { photo = String(e); }
  s.getTracks().forEach((x) => x.stop());
  return { keys: Object.keys(c), photo };
});
console.log("  this camera can:", JSON.stringify(caps));
await P.getByRole("button", { name: "Take a picture to send" }).click();
const CAM = P.getByRole("dialog", { name: "Camera" });
await P.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Take the picture"); return b && !b.disabled; }, null, { timeout: 15000 }).catch(() => {});
await P.waitForTimeout(800);
const box = await P.evaluate(() => { const r = document.querySelector('[aria-label="Camera"] video').parentElement.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const tapAt = async (x, y, hold = 0) => P.evaluate(([x, y, hold]) => new Promise((done) => {
  const el = document.querySelector('[aria-label="Camera"] video').parentElement;
  el.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 7, clientX: x, clientY: y, bubbles: true, pointerType: "touch", isPrimary: true }));
  setTimeout(() => { el.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, clientX: x, clientY: y, bubbles: true, pointerType: "touch", isPrimary: true })); done(); }, hold);
}), [x, y, hold]);
await tapAt(box.x + 100, box.y + 200, 60); await P.waitForTimeout(300);
const ring = await P.evaluate(() => { const f = document.querySelector('[data-testid="camera-focus"]'); return f ? { left: f.style.left, top: f.style.top, lock: /AE\/AF/.test(f.textContent) } : null; });
check("tap: a focus ring where you tapped", ring && ring.left === "100px" && ring.top === "200px" && !ring.lock, ring);
await P.screenshot({ path: "/tmp/cam-focus.png" });
await P.waitForTimeout(400);
await tapAt(box.x + 220, box.y + 300, 700); await P.waitForTimeout(300);
const lock = await P.evaluate(() => /AE\/AF LOCK/.test(document.querySelector('[data-testid="camera-focus"]')?.textContent ?? ""));
check("hold: focus and exposure locked there", lock);
await P.waitForTimeout(400);
// Two quick taps still flip the camera.
const tf = () => P.evaluate(() => document.querySelector('[aria-label="Camera"] video')?.style.transform ?? "");
await tapAt(box.x + 200, box.y + 400, 40); await P.waitForTimeout(80); await tapAt(box.x + 200, box.y + 400, 40); await P.waitForTimeout(2500);
check("two quick taps still flip to the front camera", (await tf()).startsWith("scale(-1"), await tf());
check("…where the flash lights the screen", (await CAM.getByTestId("camera-flash").count()) === 1);
await CAM.getByTestId("camera-flash").click(); await P.waitForTimeout(100);
check("…flash cycles off → auto → on", /Flash auto/.test(await CAM.getByTestId("camera-flash").getAttribute("aria-label")));
await CAM.getByTestId("camera-flash").click(); await CAM.getByTestId("camera-flash").click();
await CAM.getByRole("button", { name: "Flip the camera" }).click(); await P.waitForTimeout(2500);
await P.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Take the picture"); return b && !b.disabled; }, null, { timeout: 15000 }).catch(() => {});
// The grid.
await CAM.getByTestId("camera-grid-toggle").click(); await P.waitForTimeout(200);
check("grid: rule of thirds lines", (await CAM.getByTestId("camera-grid").count()) === 1);
// The timer: 3 seconds, counting down, then the picture.
await CAM.getByTestId("camera-timer").click(); await P.waitForTimeout(100);
check("timer: 3 seconds", /Timer 3 seconds/.test(await CAM.getByTestId("camera-timer").getAttribute("aria-label")));
await CAM.getByRole("button", { name: "Take the picture" }).click(); await P.waitForTimeout(400);
const counting = await CAM.getByTestId("camera-countdown").innerText().catch(() => "");
check("…it counts down", /^[123]$/.test(counting.trim()), counting);
await P.screenshot({ path: "/tmp/cam-timer.png" });
for (let i = 0; i < 20 && !(await CAM.getByRole("img", { name: "The picture you took" }).count()); i++) await P.waitForTimeout(500);
const shot = await P.evaluate(() => { const i = document.querySelector('img[alt="The picture you took"]'); return i ? { w: i.naturalWidth, h: i.naturalHeight } : null; });
check(`…then the picture's taken (${shot ? `${shot.w}×${shot.h}` : "none"})`, !!shot && shot.w > 100 && shot.h > 100, shot);
await P.screenshot({ path: "/tmp/cam-shot.png" });
check("the timer, grid and flash are remembered", await P.evaluate(() => localStorage.getItem("atlas-camera-timer") === "3" && localStorage.getItem("atlas-camera-grid") === "1" && localStorage.getItem("atlas-camera-flash") === "off"));
// The helpers: a tap maps into the camera's frame (cropped to the screen, mirrored for the front camera); a 4:3 photo's middle matches a 16:9 preview.
const unit = await P.evaluate(async () => {
  const m = await import("/src/lib/camera-controls.ts");
  return {
    mid: m.tapToFrame(195, 422, { w: 390, h: 844 }, { w: 1920, h: 1080 }, 1, false),
    edge: m.tapToFrame(0, 422, { w: 390, h: 844 }, { w: 1920, h: 1080 }, 1, false),
    mirrored: m.tapToFrame(0, 422, { w: 390, h: 844 }, { w: 1920, h: 1080 }, 1, true),
    photo: m.previewInPhoto({ w: 4000, h: 3000 }, { w: 1920, h: 1080 }),
  };
});
check("tap in the middle is the middle of the frame", Math.abs(unit.mid.x - 0.5) < 0.01 && Math.abs(unit.mid.y - 0.5) < 0.01, unit.mid);
check("…the screen's left edge is well inside the frame (it's cropped to fill the screen)", unit.edge.x > 0.3 && unit.edge.x < 0.5 && Math.abs(unit.mirrored.x - (1 - unit.edge.x)) < 0.001, unit);
check("a 4:3 photo: the 16:9 preview is its middle band", Math.abs(unit.photo.x) < 1 && Math.abs(unit.photo.w - 4000) < 1 && Math.abs(unit.photo.h - 2250) < 1 && Math.abs(unit.photo.y - 375) < 1, unit.photo);
const lens = await P.evaluate(async () => {
  const m = await import("/src/lib/camera-controls.ts");
  const real = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
  // A Samsung's cameras, listed the way it lists them: the ultra-wide first.
  navigator.mediaDevices.enumerateDevices = async () => [
    { kind: "videoinput", deviceId: "uw", label: "camera2 2, facing back" },
    { kind: "videoinput", deviceId: "front", label: "camera2 1, facing front" },
    { kind: "videoinput", deviceId: "main", label: "camera2 0, facing back" },
    { kind: "videoinput", deviceId: "tele", label: "camera2 3, facing back" },
  ];
  const picked = await m.findMainBack();
  const kept = localStorage.getItem("atlas-camera-main-back");
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: "videoinput", deviceId: "x", label: "" }];
  const unlabeled = await m.findMainBack();
  navigator.mediaDevices.enumerateDevices = real;
  m.forgetMainBack();
  return { picked, kept, unlabeled };
});
check("the main back camera, not the ultra-wide listed first (and it's remembered)", lens.picked === "main" && lens.kept === "main" && lens.unlabeled === null, lens);
check("no page errors", errs.length === 0, errs);
await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
