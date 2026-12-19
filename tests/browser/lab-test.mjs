// The test app's hunt lab: a practice trail by you with any creature, catches marked as tests
// (the real app never shows or counts them), and every creature unlocked in the field guide.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const HOME = { latitude: 36.1 + Math.random(), longitude: -86.8 - Math.random() };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { ...HOME, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lab" }) }), `lab-${Date.now().toString(36)}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (fn, data) => page.evaluate(async ([fn, data]) => { try { const m = await import("/src/lib/hunt.ts"); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [fn, data]);

await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
const card = page.getByRole("status").filter({ hasText: "Cryptid Hunt" });
const text = await card.innerText();
check("the lab is on, with the practice trail right here", /Lab/.test(text) && /Something's here/.test(text) && /Lab Trail/.test(text), text);
const marks = await page.evaluate(() => { const m = window.__atlasMap; return m?.getLayer("hunt-areas") ? m.getSource("hunt-marks").serialize().data.features.length : -1; });
check("tracks for the lab lookout (and trail) on the map", marks >= 2, marks);
await page.screenshot({ path: "tests/browser/.run/lab-card.png" });
// Pick Mothman and catch it.
await page.getByRole("combobox", { name: "Lab creature" }).selectOption("mothman"); await page.waitForTimeout(400);
await page.getByRole("button", { name: "Catch it" }).click(); await page.waitForTimeout(2500);
const reveal = page.getByRole("dialog", { name: /^You caught a Mothman/ });
check("caught the creature picked (Mothman)", (await reveal.count()) === 1, await page.evaluate(() => document.body.innerText.slice(0, 300)));
await page.screenshot({ path: "tests/browser/.run/lab-reveal.png" });
await page.getByRole("button", { name: "Into the field guide" }).click(); await page.waitForTimeout(300);
// Each in turn: two more catches, two different creatures.
await page.getByRole("combobox", { name: "Lab creature" }).selectOption(""); await page.waitForTimeout(300);
const names = [];
for (let i = 0; i < 2; i++) {
  await page.getByRole("button", { name: "Catch it" }).click(); await page.waitForTimeout(2200);
  names.push(((await page.getByRole("dialog", { name: /^You caught/ }).getAttribute("aria-label")) ?? "").replace("You caught a ", ""));
  await page.getByRole("button", { name: "Into the field guide" }).click(); await page.waitForTimeout(300);
}
check("each in turn gives a new creature every catch", names.length === 2 && names[0] && names[1] && names[0] !== names[1], names);
// Saved as tests: only the lab sees them, badges don't count them.
const real = (await call("mySpecimens")).ok ?? [];
const lab = (await call("mySpecimens", { lab: true })).ok ?? [];
check("the real app doesn't see lab catches", real.length === 0, real);
check("the lab does (marked as tests)", lab.length === 3 && lab.every((s) => s.test === true && s.spotName === "Lab Trail"), lab);
const badges = (await page.evaluate(async () => (await import("/src/lib/badges.ts")).listBadgeProgress()));
check("lab catches don't earn badges", !badges.some((b) => b.group === "Cryptids" && b.earned), badges.filter((b) => b.group === "Cryptids"));
// A lab catch doesn't use up the real daily cap or trip the speed check: a lab request with a bad kind is refused.
const bad = await call("catchCryptid", { lab: true, kind: "not-a-creature", lat: HOME.latitude, lon: HOME.longitude });
check("an unknown creature is refused", Boolean(bad.err), bad);
// Field guide: every creature unlocked.
await page.getByRole("button", { name: "Field guide" }).click(); await page.waitForTimeout(500);
const guide = await page.getByRole("dialog", { name: "Field guide" }).innerText();
const gtxt = await page.getByRole("dialog", { name: "Field guide" }).innerText(); const qi = gtxt.indexOf("???"); console.log("CONTEXT", JSON.stringify(gtxt.slice(Math.max(0, qi - 120), qi + 40)));
check("field guide: every creature and clipping unlocked (no ???)", !/\?\?\?/.test(guide) && /202 of 202 seen/.test(guide) && /Jackalope/.test(guide) && /Mothman\s+×1/.test(guide) && /Clippings · 12 of 12/i.test(guide), guide.slice(0, 300));
await page.screenshot({ path: "tests/browser/.run/lab-guide.png" });
// Strange Days on demand in the lab.
await page.keyboard.press("Escape").catch(() => {});
await page.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); hideCoveringSheet(); }); await page.waitForTimeout(600);
await page.getByLabel("Lab strange day").selectOption("something-just-landed"); await page.waitForTimeout(500);
const ufo = await page.evaluate(() => [...document.querySelectorAll("span")].filter((s) => s.style.animation?.includes("strange-fall") && s.textContent === "🛸").length);
check("lab: a strange day drifts on demand", ufo > 5, ufo);
await page.waitForTimeout(1600);
check("lab: and its clipping opens", (await page.getByRole("dialog", { name: "Clipping: Something just landed" }).count()) === 1);
await page.screenshot({ path: "tests/browser/.run/sc/lab-strange.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close(); process.exit(fails ? 1 : 0);
