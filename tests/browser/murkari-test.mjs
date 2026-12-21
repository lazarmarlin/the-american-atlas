// Lurkari, the phone's selling app: what you make or find, sold now at today's price or listed at
// yours; the town buys a fair listing within hours and makes offers; take down brings it back.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const HOME = { lat: 43.0731, lon: -89.4012 };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 6 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1"));
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.evaluate(() => localStorage.setItem("hunt-walkthrough", "done"));
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Seller" }) }), `mk-${Date.now()}@test.dev`);
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const H = "/src/lib/hunt.ts", B = "/src/lib/bounty.ts", D = "/src/lib/squatch-desk.ts";
// Stock the bag: flour and fish from the diners nearby.
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const ft = (f) => f / 364000;
const supplies = [];
for (let i = 0; i < 6; i++) supplies.push([`osm:n63000${i}`, ["flour", "flour", "flour", "fish", "fish", "sugar"][i], `Diner ${i}`, +(HOME.lat - ft(8 + i * 3)).toFixed(5), HOME.lon]);
await call(H, "devHuntSpots", { tile, spots: [], supplies });
const where = { tile, lat: HOME.lat, lon: HOME.lon, accuracy: 6 };
for (const s of supplies) await call(H, "pickUp", { ...where, supply: s[0], phase: "start" });
await page.waitForTimeout(20_500);
for (const s of supplies) await call(H, "pickUp", { ...where, supply: s[0], phase: "finish" });
const bag = (await call(H, "huntBag")).ok;
check("stocked: flour and fish", bag?.ingredients?.flour >= 3 && bag.ingredients.fish >= 2, bag?.ingredients);
// The app, from the phone.
await page.goto(BASE + "/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(6000);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
await town.locator("nav").getByRole("button", { name: /Phone/ }).click(); await page.waitForTimeout(500);
await page.getByRole("dialog", { name: "Your phone" }).getByRole("button", { name: /^Lurkari/ }).click(); await page.waitForTimeout(3000);
const app = page.getByRole("dialog", { name: "Lurkari" });
check("Lurkari opens from the phone", await app.isVisible());
await page.screenshot({ path: "tests/browser/.run/sc/murkari-sell.png" });
check("it lists what you have", (await app.getByText("Flour").count()) >= 1 && (await app.getByText("Fish").count()) >= 1, await app.innerText());
// Sell now.
const w0 = (await call(B, "myWallet")).ok.cash;
const flourRow = app.locator("li").filter({ hasText: "Flour" }).first();
await flourRow.getByRole("button", { name: /^Sell now/ }).click(); await page.waitForTimeout(1500);
const w1 = (await call(B, "myWallet")).ok.cash;
check("sell now pays right away", w1 > w0, { w0, w1 });
// List the fish.
await app.locator("li").filter({ hasText: "Fish" }).first().getByRole("button", { name: "List it" }).click(); await page.waitForTimeout(500);
const sheet = page.getByRole("dialog", { name: /^List Fish/ });
check("the list sheet suggests the town's price", /town pays about \$\d+/.test(await sheet.innerText()), await sheet.innerText());
await page.screenshot({ path: "tests/browser/.run/sc/murkari-list.png" });
await sheet.getByRole("button", { name: "One more" }).click();
await sheet.getByRole("button", { name: /^List 2 for \$/ }).click(); await page.waitForTimeout(2000);
check("listed: on Your listings", /Fish/.test(await app.innerText()) && (await app.getByRole("tab", { name: /Your listings · 1/ }).count()) === 1, await app.innerText());
const board = (await call(B, "murkariBoard")).ok;
const id = board.open[0]?.id;
check("the listing holds 2", board.open[0]?.qty === 2, board.open[0]);
const after = (await call(H, "huntBag")).ok;
check("…taken from the bag", (after.ingredients.fish ?? 0) === bag.ingredients.fish - 2, after.ingredients);
// An offer comes in; then the town buys it outright.
let st = (await call(D, "devMarketStir", { id, hours: 1, sure: "offer" })).ok;
check("the town makes an offer", st.offers.length >= 1, st);
await app.getByRole("tab", { name: /Your listings/ }).click();
await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]')?.click()); await page.waitForTimeout(500);
await page.getByRole("dialog", { name: "Lurkari" }).getByRole("tab", { name: /^Sell$/ }).click(); await page.waitForTimeout(300);
await page.getByRole("dialog", { name: "Lurkari" }).getByRole("tab", { name: /Your listings/ }).click(); await page.waitForTimeout(2500);
await page.screenshot({ path: "tests/browser/.run/sc/murkari-listings.png" });
const w2 = (await call(B, "myWallet")).ok.cash;
st = (await call(D, "devMarketStir", { id, hours: 2, sure: "buy" })).ok;
check("a fair price sells within hours", st.sold && st.buyer, st);
const w3 = (await call(B, "myWallet")).ok.cash;
check("…and pays you", w3 > w2, { w2, w3 });
const b2 = (await call(B, "murkariBoard")).ok;
check("sold this week shows it", b2.sold.length === 1 && b2.sold[0].qty === 2, b2.sold);
// Take down returns everything.
await call(B, "listGoods", { item: "ing:flour", n: 2, price: 999 });
const b3 = (await call(B, "murkariBoard")).ok;
const flourBefore = (await call(H, "huntBag")).ok.ingredients.flour ?? 0;
await call(D, "sqTakeDown", { id: b3.open[0].id });
const flourAfter = (await call(H, "huntBag")).ok.ingredients.flour ?? 0;
check("take it down: both back in the bag", flourAfter === flourBefore + 2, { flourBefore, flourAfter });
check("photos aren't sold here", /doesn't list/.test((await call(B, "listGoods", { item: "photo:x", n: 1, price: 5 })).err ?? ""));
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
