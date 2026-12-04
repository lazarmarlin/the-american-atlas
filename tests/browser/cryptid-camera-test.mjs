// The cryptid camera on its own: fake camera feed, drag to look (no sensors), find it, shoot, photo.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
async function mount(opts) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["camera"] });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  if (opts?.noCamera) await page.addInitScript(() => { if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error("no")); });
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async ({ id: id0, clearAlways }) => { let id = id0;
    const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
    const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
    const { CryptidCamera } = await import("/src/components/cryptid-camera.tsx");
    const { creatureById, CREATURES } = await import("/src/lib/cryptids.ts");
    const hash = (x) => { let h = 0; for (const ch of x) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
    if (id === "still") id = CREATURES.find((c) => c.tier === "regional" && c.body === "biped" && hash(c.id) % 4 === 0).id;
    if (clearAlways) Math.random = () => 0.001;
    window.__snaps = []; window.__fled = 0;
    const el = document.createElement("div"); document.body.appendChild(el);
    createRoot(el).render(React.createElement(CryptidCamera, { creature: creatureById.get(id), onClose: () => (window.__closed = 1), onFled: () => window.__fled++, onSnap: async (p) => { window.__snaps.push(p); return true; } }));
  }, { id: opts?.id ?? "still", clearAlways: opts?.clear });
  await page.waitForTimeout(3500);
  return { page, errs, ctx };
}
const dragBy = async (page, dx) => { await page.mouse.move(195, 400); await page.mouse.down(); await page.mouse.move(195 + dx, 400, { steps: 8 }); await page.mouse.up(); };
const aimAt = (page) => page.evaluate(() => 0); // placeholder
// 1. Live feed, drag hint, miss shots.
let { page, errs, ctx } = await mount();
const t = await page.evaluate(() => document.querySelector('[aria-label="Cryptid camera"]')?.innerText);
check("camera opens: REC, timestamp, drag hint, shutter", /REC/.test(t) && /\d{4}/.test(t) && /Drag to look around/.test(t), t);
check("a hint says which way it moved", /Something moved|This way/.test(t), t);
await page.screenshot({ path: "tests/browser/.run/cam/look.png" });
// Shoot at empty trees.
await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(400);
let t2 = await page.evaluate(() => document.querySelector('[aria-label="Cryptid camera"]')?.innerText);
check("a shot with nothing in frame: 'Just trees', a shot used", /Just trees|Follow the tracks/.test(t2) && (await page.getByLabel("2 shots left").count()) === 1, t2);
// Drag toward it until the hint goes away (the hint says left/right).
for (let i = 0; i < 60; i++) {
  const txt = await page.evaluate(() => document.querySelector('[aria-label="Cryptid camera"]')?.innerText);
  const left = await page.locator("svg.lucide-chevron-left").count();
  const right = await page.locator("svg.lucide-chevron-right").count();
  if (!left && !right && i > 0) { console.log('found after', i); break; }
  await dragBy(page, left ? 120 : -120); await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);
await page.screenshot({ path: "tests/browser/.run/cam/found.png" });
// Shoot until it's caught (peekers may duck).
for (let i = 0; i < 2 && !(await page.evaluate(() => window.__snaps.length)); i++) { await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(700); }
const snap = await page.evaluate(() => window.__snaps[0] && { clear: window.__snaps[0].clear, odds: window.__snaps[0].odds, len: window.__snaps[0].url.length, head: window.__snaps[0].url.slice(0, 23) });
check("aimed at it: the shot is the catch, a JPEG photo with odds (bigfoot regional ~1 in 25)", snap && snap.head === "data:image/jpeg;base64," && snap.len > 5000 && snap.odds >= 15 && snap.odds <= 40, snap);
if (snap) { const url = await page.evaluate(() => window.__snaps[0].url); await page.goto(url); await page.screenshot({ path: "tests/browser/.run/cam/photo-blurry.png" }); }
check("no page errors", !errs.length, errs);
await ctx.close();
// 2. Clear shot (dice forced) with no camera at all: shooting blind.
({ page, errs, ctx } = await mount({ noCamera: true, clear: true }));
const t3 = await page.evaluate(() => document.querySelector('[aria-label="Cryptid camera"]')?.innerText);
check("no camera: shooting blind, still works", /shooting blind/.test(t3), t3);
await page.screenshot({ path: "tests/browser/.run/cam/blind.png" });
for (let i = 0; i < 60; i++) { const left = await page.locator("svg.lucide-chevron-left").count(); const right = await page.locator("svg.lucide-chevron-right").count(); if (!left && !right && i > 0) break; await dragBy(page, left ? 120 : -120); await page.waitForTimeout(500); }
await page.waitForTimeout(1200);
await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(800);
const s2 = await page.evaluate(() => window.__snaps[0] && { clear: window.__snaps[0].clear, odds: window.__snaps[0].odds });
check("forced dice: a clear photo", s2?.clear === true, s2);
if (s2) { const url = await page.evaluate(() => window.__snaps[0].url); await page.goto(url); await page.screenshot({ path: "tests/browser/.run/cam/photo-clear.png" }); }
check("no page errors", !errs.length, errs);
await ctx.close();
// 3. Three misses: it bolts.
({ page, errs, ctx } = await mount({ id: "bigfoot" }));
for (let i = 0; i < 3; i++) { await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(300); }
await page.waitForTimeout(1800);
check("three misses: it bolts (onFled)", (await page.evaluate(() => window.__fled)) === 1);
await ctx.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
