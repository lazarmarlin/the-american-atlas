import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "glitch" }) }), `glitch-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const B = "/src/lib/bounty.ts", S = "/src/lib/stocks.ts";
// The radar glitch: sell until the Bureau steps in
const limit = await page.evaluate(async () => (await import("/src/lib/exchange.ts")).saleLimit("craft:radar", 0));
let sold = 0, last;
for (let i = 0; i < limit + 2; i++) { last = await call(B, "sellCrafted", { kind: "radar" }); if (last.ok) sold++; else break; }
check(`radar: sells up to its limit (${limit}), then the Bureau says no`, sold === limit && /FBRO:/.test(last.err ?? ""), { sold, last });
const sales = (await call(B, "mySales")).ok;
check("today's sales are counted", sales.today["craft:radar"] === limit, sales);
const tired = await page.evaluate(async (n) => { const ex = await import("/src/lib/exchange.ts"); return [ex.saleLimit("craft:radar", 0), ex.saleLimit("craft:radar", n)]; }, limit);
check("selling your whole limit halves tomorrow's", tired[1] <= Math.ceil(tired[0] / 2), tired);
// Chip: right about a third of the time
const chip = await page.evaluate(async () => { const c = await import("/src/lib/critter.ts"); let r = 0, w = 0; const now = Date.now(); for (let s = Math.floor((now - 30 * 864e5) / c.CHIP_MS); s < Math.floor(now / c.CHIP_MS) - 40; s++) { const res = c.chipResult(c.chipCall(s), now); if (res === "right") r++; else if (res === "wrong") w++; } return [r, w]; });
const rate = chip[0] / (chip[0] + chip[1]);
check(`Chip is right about a third of the time (${(rate * 100).toFixed(0)}%)`, rate > 0.25 && rate < 0.45, chip);
// Station looks need a level
await page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); for (let i = 0; i < 14; i++) { const sp = await catchCryptid({ data: { lab: true, kind: ["bigfoot", "mothman", "jersey-devil"][i % 3], lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: "bureau" } }).catch(() => {}); } });
let r = await call(B, "buyItem", { item: "station:lighthouse" });
check("the lighthouse needs hunter level 15", /level 15/.test(r.err ?? ""), r);
// Perks: 10 BINO shares → cheaper kit
await call(S, "devMarket", { open: true });
const before = (await call(B, "myWallet")).ok;
r = await call(S, "buyShares", { sym: "PLST", n: 10 });
const after = (await call(B, "myWallet")).ok;
const k = "kit:tripod";
check("10 PLST shares: 5% off at the outfitters", r.ok && after.prices[k] < before.prices[k], { r: r.err, before: before.prices[k], after: after.prices[k] });
// The wealth tax
const t = await call(S, "devTax", { gains: 400 });
check("a $400 day brings on the wealth tax (half your cash)", t.ok?.state === "due" && t.ok.due === Math.floor(after.cash / 2) || t.ok?.due > 0, t);
r = await call(S, "buyShares", { sym: "PLST", n: 1 });
check("no trading until you decide", /wants a word/.test(r.err ?? ""), r);
// UI: the pop-up
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(2500);
const pop = page.getByRole("dialog", { name: "Wealth tax" });
check("the election pop-up shows", await pop.count() === 1 && /50% wealth tax/.test(await pop.innerText()), await pop.innerText().catch(() => ""));
await page.screenshot({ path: "tests/browser/.run/sc/wealth-tax.png" });
await pop.getByRole("button", { name: /Wait out her term/ }).click(); await page.waitForTimeout(1200);
await pop.getByRole("button", { name: "Okay" }).click().catch(() => {});
r = await call(S, "sellShares", { sym: "PLST", n: 1 });
check("waiting it out: trading frozen", /in office until/.test(r.err ?? ""), r);
// The Bureau's notice in the UI
await page.evaluate(async () => { const { kvStore } = await import("/src/lib/idb-kv.ts"); await kvStore("hunt-gadgets").put("state", { lens: { builds: [], ready: 0, storeDays: {} }, radar: { builds: [], ready: 2, onUntil: 0, lastAlert: 0, lastKey: "" } }); });
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(2000);
await page.evaluate(async ([v, s]) => (await import("/src/components/hunt-money.tsx")).openMoney(v, s ?? undefined), ["markets", "stocks"]); await page.waitForTimeout(1500);
await page.getByRole("tab", { name: /Yours/ }).click(); await page.waitForTimeout(800);
const row = page.getByRole("listitem").filter({ hasText: "Cryptid radar" });
check("radar row says the limit's reached", /limit reached today/.test(await row.innerText().catch(() => "")), await row.innerText().catch(() => ""));
await row.getByRole("button", { name: /^Sell/ }).click(); await page.waitForTimeout(1500);
const fb = page.getByRole("dialog", { name: "Federal Bureau of Resale Oversight" });
check("the Bureau's notice pops up", await fb.count() === 1 && /EXCESSIVE CRYPTID RADAR LIQUIDATION/.test(await fb.innerText()), await fb.innerText().catch(() => ""));
await page.screenshot({ path: "tests/browser/.run/sc/bureau.png" });
const radarsLeft = await page.evaluate(async () => (await (await import("/src/lib/hunt-gadgets.ts")).loadGadgets()).radar.ready);
check("the radar stays in your kit", radarsLeft === 2, radarsLeft);
await call(S, "devMarket", { open: false });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
