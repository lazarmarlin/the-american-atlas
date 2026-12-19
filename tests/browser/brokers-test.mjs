// Money › Markets › Brokers: shorts (three risk levels), puts, margin calls, debts, and two brokers who hate each other.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 500))); if (!ok) fails++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Shorty" }) }), `sh-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const D = "/src/lib/broker-desk.ts";
await call("/src/lib/bounty.ts", "devCash", { cash: 5000 });
await call("/src/lib/stocks.ts", "devMarket", { open: true });

// The pieces.
const unit = await page.evaluate(async () => {
  const b = await import("/src/lib/brokers.ts"); const ex = await import("/src/lib/exchange.ts");
  const t0 = Date.now() - 3 * 86_400_000; const t1 = Date.now();
  // The highest BINO went over the last three days, and a trigger just under it: it must be found.
  let hi = 0, hiAt = 0; for (let t = Math.floor(t0 / 60000) * 60000 + 60000; t < t1; t += 60_000) { const p = b.assetPrice("T:BINO", t); if (p > hi) { hi = p; hiAt = t; } }
  const trig = hi - 0.0001;
  const at = b.firstCross("T:BINO", trig, t0, t1);
  return { hi, trig, at, priceAt: at ? b.assetPrice("T:BINO", at) : null, never: b.firstCross("T:BINO", hi * 2, t0, t1), margin: b.triggerPrice(10, 50, 10, 1), cap: b.triggerPrice(10, 100, 10, 2), full: b.triggerPrice(10, 25, 10, 3), premAtm: b.putPremium("T:BINO", 10, "atm", 7), premOtm: b.putPremium("T:BINO", 10, "otm", 7), pay: b.putPayout(10, 8.5) };
});
check("a short's trigger is found when the price gets there", unit.at && unit.priceAt >= unit.trig, unit);
check("and not when it never does", unit.never === null, unit);
check("triggers: margin call at 80% of collateral, cap at all of it, full risk never", unit.margin === 14 && unit.cap === 20 && unit.full === null, unit);
check("puts: 10% under costs less than at the money; pays the difference", unit.premOtm < unit.premAtm && unit.pay === 1.5, unit);

// Bernard won't let you bet against his own fund.
const nope = await call(D, "openShort", { broker: "pines", asset: "F:ponzi", units: 10, risk: 2 });
check("Pines won't short Ponzi Pines", /Absolutely not/.test(nope.err ?? ""), nope);
const cash0 = (await call(D, "myDesk")).ok.cash;
const k = await call(D, "openShort", { broker: "kettle", asset: "F:ponzi", units: 10, risk: 2 });
const sh = k.ok?.shorts?.[0];
check("Kettle shorts Ponzi Pines (capped: the full value up, plus $1)", sh && sh.risk === 2 && Math.abs(k.ok.cash - (cash0 - sh.collateral - 1)) < 0.02 && Math.abs(sh.collateral - sh.entry * 10) < 0.02, { cash0, k: k.ok?.cash, sh });
const p = await call(D, "openShort", { broker: "pines", asset: "T:BINO", units: 20, risk: 1 });
const ps = p.ok?.shorts?.find((s) => s.asset === "T:BINO");
const bino = await page.evaluate(async () => (await import("/src/lib/brokers.ts")).assetPrice("T:BINO"));
check("Pines: a 1% worse fill, half up, no commission", ps && Math.abs(ps.entry - bino * 0.99) < 0.02 && Math.abs(ps.collateral - ps.entry * 20 * 0.5) < 0.05 && ps.trigger > ps.entry, { ps, bino });
const put = await call(D, "buyPut", { broker: "kettle", asset: "T:BINO", units: 10, strike: "atm", days: 3 });
const pt = put.ok?.puts?.[0];
check("a put: strike at today's price, expiring in 3 market days", pt && Math.abs(pt.strike - bino) < 0.02 && pt.premium > 0, pt);
// Close the Ponzi short right away: collateral back, less the $1 to close and a day's borrow.
const before = (await call(D, "myDesk")).ok.cash;
const closed = await call(D, "closeShort", { id: sh.id });
const c = closed.ok?.shorts?.find((s) => s.id === sh.id);
check("closing: collateral back, give or take the move, less fees", c?.closed && Math.abs(closed.ok.cash - before - c.closed.returned) < 0.02 && c.closed.returned < sh.collateral + 5, { c, before, after: closed.ok?.cash });

// A margin call: a short sold low a few days ago, the price ran past its trigger since.
const now = Date.now();
const bnow = await page.evaluate(async () => (await import("/src/lib/brokers.ts")).assetPrice("T:BINO"));
const entry = +(bnow * 0.7).toFixed(4);
const mc = await call(D, "devBrokerShort", { broker: "kettle", asset: "T:BINO", units: 10, entry, collateral: entry * 10 * 0.5, risk: 1, at: now - 2 * 86_400_000 });
const after = await call(D, "myDesk");
const m = after.ok?.shorts?.find((s) => s.id === mc.ok?.id);
check("margin call: closed out at the trigger, a fifth of the collateral left (less fees)", m?.closed?.how === "margin call" && Math.abs(m.closed.exit - (entry + 0.8 * entry * 0.5)) < 0.01 && m.closed.returned <= entry * 10 * 0.5 * 0.2 + 0.01, m);
check("and a note says so", after.ok?.note?.some((n) => /margin call/.test(n)), after.ok?.note);
// Full risk: no auto-close; closing a big loss with little cash leaves a debt.
const fr = await call(D, "devBrokerShort", { broker: "pines", asset: "T:BINO", units: 100, entry: +(bnow * 0.5).toFixed(4), collateral: bnow * 0.5 * 100 * 0.25, risk: 3, at: now - 86_400_000 });
const spend = (await call(D, "myDesk")).ok.cash;
await call("/src/lib/bounty.ts", "devCash", { cash: -Math.floor(spend) + 5 });
const owe = await call(D, "closeShort", { id: fr.ok.id });
check("full risk: a loss past your cash is owed to the broker", owe.ok?.debt?.pines > 0 && owe.ok.cash < 1, { debt: owe.ok?.debt, cash: owe.ok?.cash, err: owe.err });
const blocked = await call(D, "openShort", { broker: "kettle", asset: "T:BINO", units: 1, risk: 2 });
check("while you owe anyone: no new trades", /You owe Pines Brokerage/.test(blocked.err ?? ""), blocked);
await call("/src/lib/bounty.ts", "devCash", { cash: 10000 });
const paid = await call(D, "payBroker", { broker: "pines" });
check("pay it off", paid.ok?.debt?.pines === 0, paid.ok?.debt);
// The put expires.
await call(D, "devBrokerClock", { at: now + 5 * 86_400_000 });
const exp = await call(D, "myDesk");
const ep = exp.ok?.puts?.find((x) => x.id === pt.id);
check("the put settles after its expiry close", ep?.settled != null && exp.ok.note.some((n) => /put on/i.test(n)), { ep, note: exp.ok?.note });
await call(D, "devBrokerClock", { at: null });

// The screen.
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(700);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: /Markets/ }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Brokers" }).first().click(); await page.waitForTimeout(1500);
check("two brokers", (await page.getByRole("tablist", { name: "Brokers" }).getByRole("tab").count()) === 2);
await page.getByRole("tab", { name: /Pines Brokerage/ }).click(); await page.waitForTimeout(600);
const pinesDesk = await page.getByRole("region", { name: "At Pines Brokerage" }).innerText();
check("Bernard: about Vance, and won't touch his own fund", /Vance Kettle is a bitter little man/.test(pinesDesk) && /Absolutely not/.test(pinesDesk), pinesDesk);
await page.getByRole("tab", { name: /Kettle & Co/ }).click(); await page.waitForTimeout(600);
const kd = page.getByRole("region", { name: "At Kettle & Co." });
await kd.getByRole("radio", { name: /3\. Full risk/ }).click(); await page.waitForTimeout(300);
check("full risk explained: no limit", /No limit/.test(await kd.innerText()));
await kd.getByRole("radio", { name: /1\. Margin call/ }).click(); await page.waitForTimeout(300);
await page.screenshot({ path: "tests/browser/.run/sc/brokers-kettle.png", fullPage: false });
await kd.getByRole("button", { name: /^Short 10 at Kettle/ }).click(); await page.waitForTimeout(1500);
check("shorting from the screen shows it under Your bets", (await page.getByRole("listitem", { name: /^Short .*Ponzi Pines/ }).count()) >= 1);
await page.getByRole("region", { name: "Your bets" }).scrollIntoViewIfNeeded(); await page.screenshot({ path: "tests/browser/.run/sc/brokers-bets.png" });
// Critter: Vance has an account, and the feud's in the AI prompt.
const acct = await page.evaluate(async () => { const c = await import("/src/lib/critter.ts"); return !!c.accountByHandle("KettleCalls"); });
check("Vance Kettle is on Critter", acct);
await call("/src/lib/stocks.ts", "devMarket", { open: false });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
