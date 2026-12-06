// Dropping a pin with a finger: the sheet opens when the finger lifts (not under it, where Android
// would select its text), the keyboard doesn't jump up, and the menu goes down.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `pin-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()).catch(() => {});
// The menu up a bit, as in the screenshot.
await page.getByRole("button", { name: "You", exact: true }).last().click().catch(() => {}); await page.waitForTimeout(900);
await page.getByRole("button", { name: "Map", exact: true }).last().click().catch(() => {}); await page.waitForTimeout(600);
const cdp = await ctx.newCDPSession(page);
const box = await page.locator(".maplibregl-canvas").boundingBox();
const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 3, 250);
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
await page.waitForTimeout(900);
check("held: nothing opens while the finger's still down", (await page.getByRole("dialog", { name: "Drop a pin here" }).count()) === 0);
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await page.waitForTimeout(700);
const sheet = page.getByRole("dialog", { name: "Drop a pin here" });
check("lifted: the sheet opens", (await sheet.count()) === 1);
const focus = await page.evaluate(() => document.activeElement?.tagName ?? "");
check("…without the keyboard jumping up (nothing's focused to type in)", focus !== "INPUT" && focus !== "TEXTAREA", focus);
const sel = await page.evaluate(() => String(window.getSelection() ?? ""));
check("…and no text selected", sel === "", sel);
const lowered = await page.evaluate(async () => { const s = (await import("/src/lib/atlas-store.ts").catch(() => null)); return document.querySelector('[data-tab="yours"]')?.getBoundingClientRect().top ?? 9999; });
check("the menu's down (the map shows)", lowered > 700, lowered);
await page.screenshot({ path: "tests/browser/.run/sc/pin-touch.png" });
// A short tap doesn't drop anything.
await sheet.getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(400);
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
await page.waitForTimeout(150);
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await page.waitForTimeout(700);
check("a quick tap doesn't", (await page.getByRole("dialog", { name: "Drop a pin here" }).count()) === 0);
// A drag (panning the map) doesn't either.
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
for (let i = 1; i <= 6; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + i * 12, y }] }); await page.waitForTimeout(80); }
await page.waitForTimeout(500);
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await page.waitForTimeout(600);
check("nor does dragging the map", (await page.getByRole("dialog", { name: "Drop a pin here" }).count()) === 0);
check("no page errors", !errs.length, errs);
await browser.close();
if (fails) process.exitCode = 1; else console.log("ALL PASS");
