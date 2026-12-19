// The hunt on a computer: the menu's column goes so the map has the whole width, and with no GPS
// fix (a computer has none) it falls back to a rough location instead of giving up.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
// A computer: precise location never comes (times out); a rough one does.
await ctx.addInitScript(() => {
  const pos = (acc) => ({ coords: { latitude: 40.44, longitude: -79.99, accuracy: acc, speed: null }, timestamp: Date.now() });
  window.__roughAsked = 0;
  const geo = {
    watchPosition: (ok, bad, opts) => { setTimeout(() => (opts?.enableHighAccuracy ? bad({ code: 3, message: "timeout" }) : ok(pos(60))), 300); return 1; },
    getCurrentPosition: (ok, bad, opts) => { if (!opts?.enableHighAccuracy) window.__roughAsked++; setTimeout(() => (opts?.enableHighAccuracy ? bad({ code: 3 }) : ok(pos(60))), 300); },
    clearWatch: () => {},
  };
  Object.defineProperty(navigator, "geolocation", { value: geo, configurable: true });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "deskhunter" }) }), `desk-${Date.now().toString(36)}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const mapW = () => page.evaluate(() => Math.round(document.querySelector(".app-map").getBoundingClientRect().width));
const before = await mapW();
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
const during = await mapW();
check("hunting: the map takes the whole width", during >= 1390 && during > before, { before, during });
const text = await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText();
check("no precise fix: a rough one's used, no error", (await page.evaluate(() => window.__roughAsked)) >= 1 && !/Couldn't/.test(text), text);
await page.screenshot({ path: "tests/browser/.run/sc/hunt-desktop.png" });
await page.getByRole("button", { name: /Stop|Close|End/ }).last().click().catch(() => {}); await page.waitForTimeout(1500);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
