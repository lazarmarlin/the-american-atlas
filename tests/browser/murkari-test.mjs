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
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.evaluate(hunt); await page.waitForTimeout(1500);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
await town.locator("nav").getByRole("button", { name: /Phone/ }).click(); await page.waitForTimeout(500);
await page.getByRole("dialog", { name: "Your phone" }).getByRole("button", { name: /^Lurkari/ }).click(); await page.waitForTimeout(3000);
const app = page.getByRole("dialog", { name: "Lurkari" });
check("Lurkari opens from the phone", await app.isVisible());
await page.screenshot({ path: "tests/browser/.run/sc/murkari-sell.png" });
// Sell now.
await app.getByRole("button", { name: /Sell now/ }).first().click(); await page.waitForTimeout(2000);
check("sold something", (await app.getByText(/Sold /).count()) > 0);
// List it.
await app.getByRole("button", { name: "List it" }).first().click(); await page.waitForTimeout(500);
await page.getByRole("dialog", { name: /List / }).getByRole("button", { name: /List / }).click(); await page.waitForTimeout(2500);
await page.screenshot({ path: "tests/browser/.run/sc/murkari-list.png" });
const board = (await call(B, "murkariBoard")).ok;
check("listed", board?.open?.length > 0, board);
// The town looks.
await call(D, "sqLook"); await page.waitForTimeout(500);
const b2 = (await call(B, "murkariBoard")).ok;
check("town looked (offer or sold)", b2?.open?.some((l) => l.offers?.length) || b2?.sold?.length, b2);
await page.getByRole("dialog", { name: "Lurkari" }).getByRole("tab", { name: /^Sell$/ }).click(); await page.waitForTimeout(300);
await page.getByRole("dialog", { name: "Lurkari" }).getByRole("tab", { name: /Your listings/ }).click(); await page.waitForTimeout(2500);
await page.screenshot({ path: "tests/browser/.run/sc/murkari-listings.png" });
// Take down.
await page.getByRole("button", { name: "Take it down" }).first().click(); await page.waitForTimeout(2000);
const b3 = (await call(B, "murkariBoard")).ok;
check("taken down", b3?.open?.length < b2.open.length, b3);
await browser.close();
if (fails) process.exit(1);
console.log("All Lurkari checks passed.");
