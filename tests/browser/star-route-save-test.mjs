// Star Route's save on the account: clearing the app's storage and signing in again brings the company
// back, the newer copy wins, and when both changed it asks. Two phones, one account.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080", SHOTS = "tests/browser/.run/sc"; mkdirSync(SHOTS, { recursive: true });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const email = `srs-${Date.now().toString(36)}@test.dev`, password = "correct-horse-9", errs = [];
async function phone(path) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  await ctx.route(/arcgis/, (r) => r.abort());
  const page = await ctx.newPage(); page.setDefaultTimeout(40_000); page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/privacy.html").catch(() => {});
  const sign = (path) => page.evaluate(([path, body]) => fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status), [path, { email, password, name: "ann" }]);
  await sign(path);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const game = page.frameLocator('iframe[title="Star Route"]');
  const open = async () => {
    await page.goto(BASE + "/"); await page.getByRole("button", { name: "Skip" }).click({ timeout: 2500 }).catch(() => {});
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^You/ }).click();
    await page.locator('[data-tab="yours"]').click().catch(() => {});
    await page.getByRole("button", { name: /Star Route/ }).click();
  };
  const back = async () => { await page.getByRole("button", { name: "Back to the Atlas" }).click(); await page.waitForTimeout(700); };
  const save = () => page.evaluate(() => JSON.parse(localStorage["star-route-app"] ?? "null"));
  const account = async () => (await call("/src/lib/star-route-save.ts", "loadStarRoute")).ok;
  return { ctx, page, sign, call, game, open, back, save, account };
}
const A = await phone("/api/auth/sign-up/email");
const near = await A.page.evaluate(async () => (await (await fetch("/atlas/counties/TN.json")).json()).filter((x) => ["Davidson", "Williamson"].some((n) => x.name.startsWith(n))));
for (const c of near) await A.call("/src/lib/marks.ts", "saveMark", { id: c.id, name: c.name, category: "county", state: "TN", lat: c.lat, lon: c.lon, sys: "", paths: [], visits: [] });
await A.call("/src/lib/home.ts", "setHome", { lat: 36.12, lon: -86.8, accuracy: 10, how: "map" });
await A.open();
await A.game.locator("#start[open]").waitFor();
await A.game.locator('[data-e="1"]').click(); await A.game.locator("[data-h=me]").click(); await A.page.waitForTimeout(1200);
check("a new company goes to the account", (await A.account())?.day === (await A.save()).day, await A.account());
// A day goes by in the game.
const day0 = (await A.save()).day;
await A.game.locator("#bl").click(); await A.game.locator(".pickb[data-l]:not([disabled])").first().click(); await A.page.waitForTimeout(300);
for (let i = 0; i < 6 && (await A.save()).day === day0; i++) {
  await A.game.locator("#send").click({ timeout: 3000 }).catch(() => {});
  await A.game.locator("#rok").click({ timeout: 1500 }).catch(() => {}); await A.page.waitForTimeout(300);
}
const played = await A.save();
check("a day went by", played.day > day0, [day0, played.day]);
await A.page.waitForTimeout(1200);
check("…and it's on the account before closing", (await A.account())?.day === played.day, [(await A.account())?.day, played.day]);
await A.back();
check("closing sends the rest", (await A.account())?.save === (await A.page.evaluate(() => localStorage["star-route-app"])));

// Cleared storage, signed in again.
await A.page.evaluate(() => localStorage.clear()); await A.ctx.clearCookies();
await A.page.goto(BASE + "/privacy.html").catch(() => {}); await A.sign("/api/auth/sign-in/email");
await A.open(); await A.game.locator("#cash").waitFor();
const again = await A.save();
check("cleared and signed in again: the company's back", again?.day === played.day && again.home === played.home && !(await A.game.locator("#start[open]").count()), again && { day: again.day });
await A.back();

// A second phone plays on; the first hasn't moved, so it takes the newer copy without asking.
const bump = (p, days) => p.page.evaluate((days) => { const s = JSON.parse(localStorage["star-route-app"]); s.day += days; localStorage["star-route-app"] = JSON.stringify(s); }, days);
const B = await phone("/api/auth/sign-in/email");
await B.open(); await B.game.locator("#cash").waitFor();
check("another phone opens the same company", (await B.save()).day === played.day);
await B.back(); await bump(B, 3); await B.call("/src/lib/star-route-save.ts", "sendStarRoute").catch(() => {});
await B.open(); await B.game.locator("#cash").waitFor(); await B.back();
check("its days go to the account", (await B.account())?.day === played.day + 3, (await B.account())?.day);
await A.open(); await A.game.locator("#cash").waitFor();
check("the first phone takes the newer copy", (await A.save()).day === played.day + 3); await A.back();
// Both move on: it asks.
await bump(B, 1); await B.open(); await B.game.locator("#cash").waitFor(); await B.back();
await bump(A, 5); await A.open();
const ask = A.page.getByTestId("star-route-choice"); await ask.waitFor();
check("both changed: it asks", new RegExp(`This phone: day ${played.day + 9}\\. Your account: day ${played.day + 5}\\.`).test(await ask.innerText()), await ask.innerText());
await A.page.screenshot({ path: `${SHOTS}/star-route-choice.png` });
await ask.getByRole("button", { name: "Play this phone's" }).click(); await A.game.locator("#cash").waitFor(); await A.back();
check("the one you pick is kept", (await A.account())?.day === played.day + 8, (await A.account())?.day);
// A late upload from a phone that's behind doesn't write over it.
const late = await B.call("/src/lib/star-route-save.ts", "keepStarRoute", { save: JSON.stringify({ ...played, day: 1 }), rev: 1 });
check("an older phone can't write over it", late.ok?.conflict === true && (await A.account())?.day === played.day + 8, late);
check("rubbish is refused", !!(await B.call("/src/lib/star-route-save.ts", "keepStarRoute", { save: "{}", rev: 0 })).err);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
