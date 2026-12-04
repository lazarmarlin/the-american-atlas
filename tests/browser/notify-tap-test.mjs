// Tapping a notification goes where it says: a Critter reply opens its thread, a fund alert Markets › Hedge
// funds, a story chapter Town, places added the Yours tab, a friend sharing Friends; with the app (and the hunt) already open too.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
const P = await ctx.newPage(); const errs = []; P.on("pageerror", (e) => errs.push(e.message));
await P.goto(BASE + "/"); await P.waitForTimeout(3000);
await P.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Tapper" }) }), `tap-${Date.now()}@test.dev`);
await P.goto(BASE + "/"); await P.waitForTimeout(3500);
await P.getByRole("button", { name: "Skip" }).click().catch(() => {});
const tap = (extra) => P.evaluate((e) => window.__tapNote(e), extra);
const dismissGift = async () => { const g = P.getByRole("dialog", { name: /Delivery System/ }); if (await g.count()) await g.getByRole("button").last().click(); };

// App open, hunt closed: a Critter reply.
const post = { id: "test-post-1", at: Date.now() - 60000, who: { handle: "daleridge", name: "Dale Pruitt", emoji: "🧔" }, text: "Saw tracks out by the quarry this morning.", replies: 0, reposts: 0, likes: 0, kind: "sighting" };
await tap({ open: "critter", post: JSON.stringify(post) }); await P.waitForTimeout(3500); await dismissGift();
await P.waitForTimeout(1500);
const t1 = await P.evaluate(() => document.body.innerText);
await P.screenshot({ path: "tests/browser/.run/sc/tap-critter.png" });
check("Critter reply: the hunt opens on Money › Critter with the thread", /Critter/.test(t1) && /Saw tracks out by the quarry/.test(t1), t1.slice(0, 400));
// Close the thread; now the hunt's open: a fund alert.
await P.keyboard.press("Escape").catch(() => {}); await P.waitForTimeout(500);
await tap({ open: "money", view: "markets", sub: "funds" }); await P.waitForTimeout(2000);
const sel = await P.evaluate(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((t) => t.textContent.trim()));
check("fund alert with the hunt open: Markets › Hedge funds", sel.some((s) => /Markets/.test(s)) && sel.some((s) => /Hedge funds/.test(s)), sel);
// A story chapter: Town.
await tap({ open: "town" }); await P.waitForTimeout(2000);
const sel2 = await P.evaluate(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((t) => t.textContent.trim()));
check("a story chapter: Basecamp › Town › Story", sel2.some((s) => /Town/.test(s)) && sel2.some((s) => /Story/.test(s)), sel2);
// The Monday Squatchslist alert: Town › Squatchslist; and its times are Mondays 13:30 UTC.
await tap({ open: "town", screen: "list" }); await P.waitForTimeout(2000);
check("New on Squatchslist: Town › Squatchslist", (await P.getByLabel("Squatchslist", { exact: true }).count()) === 1);
// Out of the hunt; places added → Yours, a friend sharing → Friends.
await P.goto(BASE + "/"); await P.waitForTimeout(3500);
await P.getByRole("button", { name: "Recap", exact: true }).click().catch(() => {}); await P.waitForTimeout(500);
await tap({ open: "atlas", tab: "friends" }); await P.waitForTimeout(800);
check("a friend sharing: the Friends tab", (await P.getByRole("button", { name: "Friends", exact: true, pressed: true }).count()) === 1);
await tap({ open: "atlas", tab: "yours" }); await P.waitForTimeout(800);
check("places added: the Yours tab", (await P.getByRole("button", { name: "Yours", exact: true, pressed: true }).count()) === 1);
// Chat streaks: who gets a reminder, when, and what it says.
const sn = await P.evaluate(async () => {
  const { streakNotes } = await import("/src/lib/streak-alerts.ts");
  const now = Date.parse("2026-12-04T20:00:00Z");
  const end = Date.parse("2026-12-05T05:00:00Z");
  const names = new Map([["a", "Sam"], ["b", "Jo"], ["c", "Lee"]]);
  return streakNotes({ a: { days: 12, today: { me: false, them: false }, endsAt: end }, b: { days: 5, today: { me: false, them: true }, endsAt: Date.parse("2026-12-04T21:00:00Z") }, c: { days: 3, today: { me: true, them: false }, endsAt: end } }, names, now);
});
check("streak reminders: 3 hours before the end, not for one you've already answered", sn.length === 2 && sn[0].at === Date.parse("2026-12-05T02:00:00Z") && /12-day streak with Sam/.test(sn[0].title) && !sn.some((n) => /Lee/.test(n.title)), sn);
check("late in the day: right away, and says the other's done their part", sn[1] && sn[1].at < Date.parse("2026-12-04T20:01:00Z") && /Jo already sent something today/.test(sn[1].body), sn[1]);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
