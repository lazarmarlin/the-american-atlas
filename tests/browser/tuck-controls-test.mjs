// The map's card and filters tuck into one small button for more map, and stay tucked next time.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(BASE + "/"); await p.waitForTimeout(2500);
await p.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "x" }) }), `tuck-${Date.now()}@t.dev`);
await p.goto(BASE + "/"); await p.waitForTimeout(4000);
await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
const shown = async () => ({ card: await p.getByText(/on the map$/).first().isVisible().catch(() => false), explorer: await p.getByRole("button", { name: "Explorer" }).isVisible().catch(() => false), pill: await p.getByRole("button", { name: "Show the map controls" }).isVisible().catch(() => false), bottom: await p.getByTestId("map-bottom-row").isVisible().catch(() => false) });
// A new account opens with You half up: down to the map first.
const toMap = async () => { if (await p.getByText(/on the map$/).first().isVisible().catch(() => false)) return; await p.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Map/ }).click(); await p.waitForTimeout(800); };
await toMap();
let s = await shown();
check("to start: the card and filters show, and the row along the bottom", s.card && s.explorer && !s.pill && s.bottom, s);
await p.getByRole("button", { name: "Tuck the map controls away" }).click(); await p.waitForTimeout(400);
s = await shown();
check("tuck them away: one small button instead (the bottom row goes too)", !s.card && !s.explorer && s.pill && !s.bottom, s);
await p.reload(); await p.waitForTimeout(4000);
if (!(await p.getByRole("button", { name: "Show the map controls" }).isVisible().catch(() => false))) { await p.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Map/ }).click(); await p.waitForTimeout(800); }
s = await shown();
check("…still tucked away next time", !s.card && !s.explorer && s.pill, s);
await p.getByRole("button", { name: "Show the map controls" }).click(); await p.waitForTimeout(400);
s = await shown();
check("tap it: everything's back", s.card && s.explorer && !s.pill && s.bottom, s);
await p.locator('nav[aria-label="Main"]').getByRole("button", { name: /^You/ }).click(); await p.waitForTimeout(800);
s = await shown();
check("open You: top and bottom both step aside (no button either)", !s.card && !s.explorer && !s.pill && !s.bottom, s);
await p.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Map/ }).click(); await p.waitForTimeout(800);
s = await shown();
check("…back to Map: they're back", s.card && s.explorer && s.bottom, s);

// Settings: tuck while moving the map, and while a place card is open.
await p.locator("text=Settings").count();
await p.evaluate(async () => { const m = await import("/src/lib/atlas-settings.ts"); m.useSettings.getState().setTuckOnMove(true); m.useSettings.getState().setTuckWithCard(true); });
await p.waitForFunction(() => window.__atlasMap?.loaded?.(), null, { timeout: 30000 }).catch(() => {});
const box = await p.evaluate(() => { const r = window.__atlasMap.getCanvas().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.4 }; });
// A move by hand (the map tells moves you make from ones it makes itself by the touch that started them).
await p.evaluate(() => { window.__atlasMap.panBy([300, 0], { duration: 1500 }, { originalEvent: new MouseEvent("mousemove") }); });
await p.waitForTimeout(400);
await p.waitForTimeout(500);
s = await shown();
check("setting on: moving the map tucks them away", !s.card && !s.explorer && s.pill, s);
await p.waitForTimeout(2800);
s = await shown();
check("…and they come back a moment after you stop", s.card && s.explorer && !s.pill, s);
await p.evaluate(async () => (await import("/src/lib/marks.ts")).saveMark({ data: { id: "county:47037", name: "Davidson County", category: "county", state: "TN", lat: 36.17, lon: -86.78, sys: "", paths: [], visits: [{ id: "v1", visitedOn: "2026-10-05", note: "", photo: "" }] } }));
await p.reload(); await p.waitForTimeout(4000);
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Yours")?.click()); await p.waitForTimeout(800);
await p.getByText("Davidson County").first().click(); await p.waitForTimeout(1500);
s = await shown();
check("setting on: a place card open tucks them away", !s.card && !s.explorer && s.pill, s);
await p.getByRole("button", { name: "Show the map controls" }).click(); await p.waitForTimeout(400);
s = await shown();
check("…tap the button: they show (while that card's open)", s.card && s.explorer, s);
await p.evaluate(async () => { const m = await import("/src/lib/atlas-settings.ts"); m.useSettings.getState().setTuckOnMove(false); m.useSettings.getState().setTuckWithCard(false); });
check("no page errors", errs.length === 0, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
