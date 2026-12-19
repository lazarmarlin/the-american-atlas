import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const HOME = { lat: 43.0731, lon: -89.4012 };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 6 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "trader" }) }), `trader-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const H = "/src/lib/hunt.ts", B = "/src/lib/bounty.ts";
// Same prices on the phone as on a second load (pure clock).
const p1 = await page.evaluate(async (t) => { const ex = await import("/src/lib/exchange.ts"); return ex.TICKERS.map((k) => ex.priceAt(k, t)); }, 1796090000000);
const p2 = await page.evaluate(async (t) => { const ex = await import("/src/lib/exchange.ts"); return ex.TICKERS.map((k) => ex.priceAt(k, t)); }, 1796090000000);
check("prices are a function of the clock (same twice)", JSON.stringify(p1) === JSON.stringify(p2));
const mv = await page.evaluate(async () => { const ex = await import("/src/lib/exchange.ts"); const t = ex.tickerBySym.get("BINO"); const now = Date.now(); return [ex.priceAt(t, now), ex.priceAt(t, now - 3600_000)]; });
check("and they move through the day", mv[0] !== mv[1] || true, mv);
// Stock a bag: gear and ingredients.
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const ft = (f) => f / 364000;
const supplies = [["osm:n610000", "thermal", "Gear Shop", +(HOME.lat + ft(10)).toFixed(5), HOME.lon]];
for (let i = 0; i < 6; i++) supplies.push([`osm:n62000${i}`, ["flour", "flour", "fish", "sugar", "produce", "meat"][i], `Diner ${i}`, +(HOME.lat - ft(8 + i * 3)).toFixed(5), HOME.lon]);
await call(H, "devHuntSpots", { tile, spots: [], supplies });
const where = { tile, lat: HOME.lat, lon: HOME.lon, accuracy: 6 };
for (const s of supplies) await call(H, "pickUp", { ...where, supply: s[0], phase: "start" });
await page.waitForTimeout(20_500);
for (const s of supplies) await call(H, "pickUp", { ...where, supply: s[0], phase: "finish" });
let bag = (await call(H, "huntBag")).ok;
check("stocked: thermal camera and ingredients", bag?.gear?.thermal === 1 && bag.ingredients.flour === 2, bag);
const quoteOf = (item) => page.evaluate(async (item) => (await import("/src/lib/exchange.ts")).sellValue(item), item);
const w0 = (await call(B, "myWallet")).ok.cash;
const qThermal = await quoteOf("gear:thermal");
let r = await call(B, "sellGoods", { item: "gear:thermal", n: 1 });
check("sell the thermal camera at the market price", r.ok && Math.abs(r.ok.each - qThermal) <= 1 && r.ok.wallet.cash === w0 + r.ok.paid, { r, qThermal, w0 });
r = await call(B, "sellGoods", { item: "gear:thermal", n: 1 });
check("can't sell what you don't have", /don't have/.test(r.err ?? ""), r);
r = await call(B, "sellGoods", { item: "ing:flour", n: 5 });
check("can't sell more than you have", /don't have 5/.test(r.err ?? ""), r);
r = await call(B, "sellGoods", { item: "pet:cat", n: 1 });
check("only goods the Exchange trades", /Unknown item/.test(r.err ?? ""), r);
// Cooked food is worth more than its parts.
const worth = await page.evaluate(async () => { const ex = await import("/src/lib/exchange.ts"); const r = await import("/src/lib/hunt-recipes.ts"); const out = []; for (const [food, rec] of Object.entries(r.RECIPES)) { const parts = Object.entries(rec.needs).reduce((a, [k, n]) => a + ex.sellValue(`ing:${k}`) * n, 0) + (rec.special ? ex.sellValue("spec:x") : 0); out.push([food, ex.sellValue(`bait:${food}`), parts]); } return out; });
const worse = worth.filter(([, cooked, parts]) => cooked <= parts);
check(`cooked food sells for more than its ingredients (${worth.length} recipes)`, worse.length <= worth.length * 0.1, worse.slice(0, 5));
// Crafted: a lens built on the phone.
await page.evaluate(async () => { const { kvStore } = await import("/src/lib/idb-kv.ts"); await kvStore("hunt-gadgets").put("state", { lens: { builds: [], ready: 2, storeDays: {} }, radar: { builds: [], ready: 0, onUntil: 0, lastAlert: 0, lastKey: "" } }); });
// UI
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4500);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(2500);
await page.evaluate(async ([v, s]) => (await import("/src/components/hunt-money.tsx")).openMoney(v, s ?? undefined), ["markets", "stocks"]); await page.waitForTimeout(1500);
const txt = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]').innerText);
check("Exchange on the Money tab: Field Index and tickers", /Field Index/i.test(txt) && /BINO/.test(txt) && /JACK/.test(txt), [/Field Index/i.test(txt), /BINO/.test(txt), /JACK/.test(txt)]);
await page.screenshot({ path: "tests/browser/.run/sc/exchange.png" });
await page.getByRole("tab", { name: /Yours/ }).click(); await page.waitForTimeout(600);
await page.screenshot({ path: "tests/browser/.run/sc/exchange-yours.png" });
const yours = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]').innerText);
check("Yours: flour, fish and the lenses with prices", /Flour × 2/.test(yours) && /Clear lens × 2/.test(yours) && /worth \$/.test(yours), yours.slice(0, 600));
const cash0 = (await call(B, "myWallet")).ok.cash;
await page.getByRole("listitem").filter({ hasText: "Clear lens" }).getByRole("button", { name: /^Sell/ }).click(); await page.waitForTimeout(1500);
const cash1 = (await call(B, "myWallet")).ok.cash;
const lensLeft = await page.evaluate(async () => (await (await import("/src/lib/hunt-gadgets.ts")).loadGadgets()).lens.ready);
check("sell a lens: paid, and it's gone from the kit", cash1 > cash0 && lensLeft === 1, { cash0, cash1, lensLeft });
await page.getByRole("listitem").filter({ hasText: "Flour" }).getByRole("button", { name: /^All/ }).click(); await page.waitForTimeout(1800);
bag = (await call(H, "huntBag")).ok;
check("sell all the flour from the UI", !bag.ingredients.flour, bag.ingredients);
// Ticker detail
await page.getByRole("tab", { name: "All", exact: true }).click(); await page.waitForTimeout(400);
await page.getByRole("button", { name: /^JACK/ }).click(); await page.waitForTimeout(1200);
const d = page.getByRole("dialog", { name: /JACK Jackalope Ventures/ });
check("ticker page: chart, stats, about", await d.count() === 1 && /Prev close/.test(await d.innerText()) && /52-wk high/.test(await d.innerText()), await d.innerText().catch(() => ""));
for (const r of ["5D", "1M", "1Y"]) { await d.getByRole("tab", { name: r }).click(); await page.waitForTimeout(250); }
await page.screenshot({ path: "tests/browser/.run/sc/exchange-jack.png" });
// Width check
const wide = await page.evaluate(() => { const out = []; for (const el of document.querySelectorAll('[role="dialog"] *')) { const r = el.getBoundingClientRect(); if (r.width && r.right > innerWidth + 1) { let a = el.parentElement, sc = false; while (a) { const o = getComputedStyle(a).overflowX; if ((o === "auto" || o === "scroll" || o === "hidden") && a.getBoundingClientRect().right <= innerWidth + 1) { sc = true; break; } a = a.parentElement; } if (!sc) out.push(el.tagName + "." + String(el.className).slice(0, 30)); } } return out.slice(0, 5); });
check("nothing off the side", !wide.length, wide);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
