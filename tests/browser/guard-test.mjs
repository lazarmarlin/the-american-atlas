import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
async function person(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.evaluate(async (email) => {
    const body = JSON.stringify({ email, password: "correct-horse-9", name: email.split("@")[0] });
    const r = await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body });
    if (!r.ok) await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body });
  }, email);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (fn, data) => page.evaluate(async ([fn, data]) => { try { const m = await import("/src/lib/bounty.ts"); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [fn, data]);
  return { page, call, errs };
}
const P = await person(`player-${Date.now()}@test.dev`);
let ok = 0, refused = null;
for (let i = 0; i < 45; i++) { const r = await P.call("spendFilm"); if (r.err) { refused = r.err; break; } ok++; }
check("speed limit: 40 shots a minute, then refused", ok === 40 && /Slow down/.test(refused ?? ""), [ok, refused]);
const led = (await P.call("myLedger")).ok;
check("my ledger loads", Array.isArray(led), led);
await P.call("buyFilm", { rolls: 1 }).catch(() => {});
const rep = (await P.call("economyReport")).ok;
check("not an admin: nothing", rep.admin === false && rep.cash === undefined, rep);
let e = await P.call("adminLedger", { email: "x@test.dev" });
check("not an admin: no lookups", /Admins only/.test(e.err ?? ""), e);
const A = await person("econ-boss@test.dev");
const r2 = (await A.call("economyReport")).ok;
check("admin: the report", r2.admin === true && typeof r2.cash === "number" && Array.isArray(r2.week) && r2.blocked.some((b) => b.action === "shot"), r2);
const email = await P.page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email);
const look = (await A.call("adminLedger", { email })).ok;
check("admin: a player's history", look && typeof look.cash === "number" && Array.isArray(look.lines), look);
// UI
await A.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await A.page.getByRole("button", { name: "Cryptid Hunt" }).click(); await A.page.waitForTimeout(4000);
await A.page.getByRole("button", { name: "Basecamp" }).click(); await A.page.waitForTimeout(800);
await A.page.getByRole("tab", { name: "Money" }).click(); await A.page.waitForTimeout(2500);
await A.page.getByRole("button", { name: /Money history/ }).click(); await A.page.waitForTimeout(1200);
const t = await A.page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "");
check("money tab: history + admin box", /Money history/i.test(t) && /Economy · admin/i.test(t), t.slice(-800));
await A.page.getByText(/Economy · admin/i).scrollIntoViewIfNeeded();
await A.page.screenshot({ path: "tests/browser/.run/sc/admin.png" });
check("no page errors", !P.errs.length && !A.errs.length, [...P.errs, ...A.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
