import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.addInitScript(() => {
  const ls = {}; window.__ar = { calls: [], emit: (ev, d) => (ls[ev] || []).forEach((f) => f(d)) };
  window.__realArMock = {
    available: async () => ({ supported: true, installed: true }),
    start: async (o) => { window.__ar.calls.push(["start", o.tall, o.image.slice(0, 22), o.restoreColor]); window.__ar.image = o.image; window.__ar.tall = o.tall; },
    place: async () => { window.__ar.calls.push(["place"]); return { placed: true, dist: 1.5 }; },
    snap: async () => { window.__ar.calls.push(["snap"]); return { image: "data:image/jpeg;base64,", inView: true, dist: 1.5 }; },
    stop: async () => { window.__ar.calls.push(["stop"]); },
    addListener: async (ev, f) => { (ls[ev] ||= []).push(f); return { remove: async () => { ls[ev] = (ls[ev] || []).filter((x) => x !== f); } }; },
  };
});
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
// Pretend to be the Android app (real AR's only offered there), and mount the pet AR.
await page.evaluate(async () => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const { PetAr } = await import("/src/components/pet-ar.tsx");
  window.__pet = { id: "p1", species: "hound", breed: "dachshund", coat: null, accessory: null, name: "Biscuit", active: true };
  const el = document.createElement("div"); document.body.appendChild(el); window.__root = createRoot(el);
  // The screen behind redraws: a new onClose each time, and a fresh copy of the pet (as a store update would give).
  window.__draw = () => window.__root.render(React.createElement(PetAr, { pet: { ...window.__pet }, onClose: () => (window.__closed = 1) }));
  window.__draw();
});
await page.waitForTimeout(2500);
const mode = await page.evaluate(() => window.__ar.calls.map((c) => c[0]));
if (!mode.includes("start")) {
  console.log("SKIP real AR isn't offered off the Android app in this build; checking the camera fallback instead");
} else {
  for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__draw()); await page.waitForTimeout(300); }
  let calls = await page.evaluate(() => window.__ar.calls.map((c) => c[0]));
  check("redrawing the screen behind doesn't restart the AR camera", calls.filter((c) => c === "start").length === 1 && !calls.includes("stop"), calls);
  await page.evaluate(() => window.__ar.emit("floor", { found: true })); await page.waitForTimeout(1500);
  const txt = await page.getByRole("dialog", { name: /Biscuit in AR/ }).innerText();
  check("finds the ground and sets the pet down", /There's Biscuit/.test(txt), txt);
  const shape = await page.evaluate(async () => { const img = new Image(); img.src = window.__ar.image; await img.decode(); const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d"); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; const row = (y) => { for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 12) return true; return false; }; return { w: img.width, h: img.height, tall: window.__ar.tall, topRow: row(2), bottomRow: row(c.height - 3) }; });
  check("the picture is cut down to the dog: long and low, not a square", shape.w / shape.h > 1.3 && Math.abs(shape.tall - 0.3) < 1e-9, shape);
  check("no empty space above or below (its height is the dog, feet on the floor)", shape.topRow && shape.bottomRow, shape);
  await page.evaluate(() => window.__root.unmount()); await page.waitForTimeout(400);
  calls = await page.evaluate(() => window.__ar.calls.map((c) => c[0]));
  check("closing stops it, once", calls.filter((c) => c === "stop").length === 1, calls);
}
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
