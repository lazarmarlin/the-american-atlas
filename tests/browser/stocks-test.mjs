import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "bull" }) }), `bull-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const S = "/src/lib/stocks.ts", B = "/src/lib/bounty.ts";
// Players' pushes move the next close, the same for everyone
const pushed = await page.evaluate(async () => { const ex = await import("/src/lib/exchange.ts"); const pm = await import("/src/lib/photo-market.ts"); const t = ex.tickerBySym.get("FISH"); const d = pm.marketDay() + 1; const before = ex.closeOn(t, d); ex.setDemand({ [String(d)]: { FISH: ex.pushFrom(-500) } }); const after = ex.closeOn(t, d); ex.setDemand({}); return [before, after, ex.pushFrom(-500), ex.pushFrom(10)]; });
check("heavy selling pushes the next close down (at most 3%)", pushed[1] < pushed[0] && pushed[2] >= -0.03 && pushed[3] > 0, pushed);
const open = await page.evaluate(async () => (await import("/src/lib/exchange.ts")).marketOpen());
console.log("market open:", open);
// Cash
await page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); for (let i = 0; i < 6; i++) { const sp = await catchCryptid({ data: { lab: true, kind: ["bigfoot", "mothman"][i % 2], lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: "bureau" } }).catch(() => {}); } });
const cash0 = (await call(B, "myWallet")).ok.cash;
await call(S, "devMarket", { open: false });
let r = await call(S, "buyShares", { sym: "NEWS", n: 3 });
if (open) {
  check("buy 3 NEWS: cash down by the cost, shares held", r.ok && r.ok.portfolio.holdings.find((h) => h.sym === "NEWS")?.shares === 3 && r.ok.portfolio.cash === cash0 - r.ok.total, r);
  r = await call(S, "buyShares", { sym: "THRM", n: 100 });
  check("can't buy more than you can afford", /Not enough/.test(r.err ?? ""), r);
  r = await call(S, "sellShares", { sym: "NEWS", n: 5 });
  check("can't sell shares you don't have", /don't have 5/.test(r.err ?? ""), r);
  r = await call(S, "buyShares", { sym: "FILM", n: 1 });
  check("film is bought at the counter", /counter/.test(r.err ?? ""), r);
  const sell = await call(S, "sellShares", { sym: "NEWS", n: 2 });
  check("sell 2: paid, 1 left", sell.ok && sell.ok.portfolio.holdings.find((h) => h.sym === "NEWS")?.shares === 1, sell);
} else {
  check("closed market: no trading", /closed/.test(r.err ?? ""), r);
}
// UI: the ticker page's trade panel
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1500);
await page.evaluate(async () => (await import("/src/components/hunt-money.tsx")).openMoney("markets", "stocks"));
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /^BINO/ }).click(); await page.waitForTimeout(1000);
const sheet = page.getByRole("dialog", { name: /BINO/ });
const panel = sheet.getByRole("region", { name: "Trade" });
check("trade panel on the ticker page", await panel.count() === 1);
await panel.scrollIntoViewIfNeeded();
if (open) {
  const c0 = (await call(B, "myWallet")).ok.cash;
  await panel.getByRole("button", { name: /^Buy 1/ }).click(); await page.waitForTimeout(1500);
  const said = await panel.innerText();
  check("buy from the page: owned and noted", /You own 1 share/.test(said) && /Bought 1 share/.test(said), said);
  const c1 = (await call(B, "myWallet")).ok.cash;
  check("cash went down", c1 < c0, [c0, c1]);
}
await page.screenshot({ path: "tests/browser/.run/sc/trade.png" });
await sheet.getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(500);
await page.getByRole("tab", { name: /Yours/ }).click(); await page.waitForTimeout(800);
const y = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]').innerText);
if (open) check("Yours lists your stocks and their worth", /Your stocks are worth/.test(y) && /BINO/.test(y) && /NEWS/.test(y), y.slice(0, 600));
await page.screenshot({ path: "tests/browser/.run/sc/trade-yours.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
