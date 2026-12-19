import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) } } }, [mod, fn, data]);

// 1. The date picker (rendered on its own)
await page.evaluate(async () => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const { DateField } = await import("/src/components/date-field.tsx");
  const el = document.createElement("div"); el.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:99;padding:16px;background:#121410"; document.body.appendChild(el);
  window.__dateRoot = createRoot(el); window.__days = []; let v = "2026-11-20";
  const draw = () => window.__dateRoot.render(React.createElement(DateField, { label: "Visit date", value: v, max: "2026-11-25", onChange: (d) => { window.__days.push(d); v = d; draw(); }, className: "h-11 w-full rounded-lg border border-line px-3 text-sm" }));
  draw();
});
await page.waitForTimeout(500);
const df = page.getByRole("button", { name: /^Visit date:/ });
check("date field shows the day nicely", /Fri, Nov 20, 2026/.test(await df.innerText()), await df.innerText());
await df.click();
const cal = page.getByRole("dialog", { name: "Visit date" });
await cal.waitFor({ timeout: 15000 }).catch(() => {});
check("opens the app's calendar on that month", (await cal.count()) === 1 && /November 2026/.test(await cal.innerText()));
check("days after the max can't be picked", await cal.getByRole("button", { name: "Thu, Nov 26, 2026" }).isDisabled() && !(await cal.getByRole("button", { name: "Tue, Nov 24, 2026" }).isDisabled()));
await page.screenshot({ path: "tests/browser/.run/sc/date-picker.png" });
await cal.getByRole("button", { name: "A month back" }).click();
check("month back", /October 2026/.test(await cal.innerText()));
await cal.getByRole("button", { name: "A year back" }).click();
check("year back", /October 2025/.test(await cal.innerText()));
await cal.getByRole("button", { name: "Sun, Oct 12, 2025" }).click(); await page.waitForTimeout(300);
check("pick a day: chosen, closed", (await cal.count()) === 0 && (await page.evaluate(() => window.__days)).join() === "2025-10-12");
await df.click(); await cal.getByRole("button", { name: "Clear" }).click(); await page.waitForTimeout(300);
check("clear", (await page.evaluate(() => window.__days)).at(-1) === null && /Pick a day/.test(await df.innerText()));
await page.evaluate(() => { window.__dateRoot.unmount(); });

// 2. Fund alerts (pure): a sharp day is the first crossing, and only once
const fa = await page.evaluate(async () => {
  const a = await import("/src/lib/fund-alerts.ts"); const hf = await import("/src/lib/hedge-funds.ts"); const ex = await import("/src/lib/exchange.ts"); const pm = await import("/src/lib/photo-market.ts");
  const today = pm.marketDay();
  for (let d = today; d < today + 120; d++) for (const id of ["sasquatch", "inverse", "arb", "lazy", "hedge"]) {
    const start = d * 86_400_000 + 5 * 3_600_000 + (ex.OPEN_MIN - 1) * 60_000;
    const notes = a.fundNotes([{ key: id, units: 10 }], start);
    if (notes.length) {
      const n = notes[0]; const prev = hf.navClose(id, d - 1);
      return { id, d, count: notes.length, title: n.title, crossed: hf.navAt(id, n.at) / prev - 1, before: hf.navAt(id, n.at - 5 * 60_000) / prev - 1 };
    }
  }
  return null;
});
check("fund alerts: a fund's sharp day, at the first 5-minute mark it's 3% down", fa && fa.count === 1 && fa.crossed <= -0.03 && fa.before > -0.03 && /down/.test(fa.title), fa);
const pzNotes = await page.evaluate(async () => { const a = await import("/src/lib/fund-alerts.ts"); const hf = await import("/src/lib/hedge-funds.ts"); const key = hf.unitKey("ponzi"); const ps = hf.ponziState(); return ps.shut ? "shut" : a.fundNotes([{ key, units: 5 }], Date.now(), [{ at: Date.now() + 3_600_000, text: "Our auditor, Gary, has decided to pursue other opportunities." }]).map((n) => n.title); });
check("fund alerts: Ponzi Pines chatter for those in it", pzNotes === "shut" || pzNotes.some((t) => /People are talking about Ponzi Pines/.test(t)), pzNotes);

// Sign in for the rest
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Polly" }) }), `po-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await call("/src/lib/bounty.ts", "devCash", { cash: 5000 });
await call("/src/lib/hunt.ts", "devXp", { xp: 5000 });

// 3. Ponzi Pines trophies (staged on the server)
const F = "/src/lib/funds.ts";
let pz = (await call(F, "fundsBoard")).ok.house.find((h) => h.id === "ponzi");
if (!pz.ponzi.shut) {
  await call(F, "devFunds", { warnIn: 3 });
  await call(F, "investHouse", { id: "ponzi", amount: 100 });
  await call(F, "devFunds", { unlock: true });
  let r = await call(F, "redeemHouse", { key: pz.key });
  check("out of Ponzi Pines in the warning days: the \"Saw It Coming\" plaque", r.ok?.trophy === "\"Saw It Coming\" plaque", r);
  await call(F, "investHouse", { id: "ponzi", amount: 100 });
  await call(F, "devFunds", { collapse: true });
  r = await call(F, "redeemHouse", { key: pz.key });
  check("rode it all the way down: Bernard's #1 Fan mug", r.ok?.trophy === "Bernard's #1 Fan mug", r);
  const den = (await call("/src/lib/pets.ts", "myDen")).ok;
  check("both trophies are yours", ["saw-it-coming", "bernard-mug"].every((id) => den.owned.includes(id)), den.owned);
} else console.log("SKIP Ponzi Pines already shut on this server");

// 4. Money › Shops screens, and the close-fund confirmation
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1500);
await page.evaluate(async () => (await import("/src/components/hunt-money.tsx")).openMoney("shops", "gear")); await page.waitForTimeout(1000);
const ss = page.getByRole("tablist", { name: "Shops screens" });
check("Shops: Gear, Brand deals, Repairs, Reviews, Pets, Insurance", (await ss.getByRole("tab").allInnerTexts()).join() === "Gear,Brand deals,Repairs,Reviews,Pets,Insurance", await ss.getByRole("tab").allInnerTexts());
await ss.getByRole("tab", { name: "Repairs" }).click(); await page.waitForTimeout(1500);
check("Repairs: an empty bench says what it's for", /Nothing on the bench/.test(await page.locator("body").innerText()));
await ss.getByRole("tab", { name: "Brand deals" }).click(); await page.waitForTimeout(1500);
const dt = await page.locator("body").innerText();
check("Brand deals: sponsors, drop, dividends; no repair bench or reviews", /SPONSORS/i.test(dt) && /WEEKEND DROP/i.test(dt) && !/REVIEW YOUR GEAR/i.test(dt), dt.slice(0, 300));
await call(F, "createFund", { name: "Polly's Prudent Fund" });
await page.evaluate(async () => (await import("/src/components/hunt-money.tsx")).openMoney("markets", "funds")); await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Close fund" }).click(); await page.waitForTimeout(400);
const conf = page.getByRole("dialog", { name: /Close Polly's Prudent Fund\?/ });
check("closing a fund asks in the app's own sheet", (await conf.count()) === 1 && /can't be undone/.test(await conf.innerText()));
await page.screenshot({ path: "tests/browser/.run/sc/confirm.png" });
await conf.getByRole("button", { name: "Cancel" }).click(); await page.waitForTimeout(500);
check("cancel: the fund's still open", (await call(F, "fundsBoard")).ok.myFund?.name === "Polly's Prudent Fund");
await page.getByRole("button", { name: "Close fund" }).click(); await page.waitForTimeout(300);
await conf.getByRole("button", { name: "Close the fund" }).click(); await page.waitForTimeout(2500);
check("confirm: closed", !(await call(F, "fundsBoard")).ok.myFund);
check("alerts button in the funds screen", (await page.getByRole("button", { name: /^Alerts/ }).count()) === 1);
await page.locator('[role="dialog"][aria-label="Basecamp"]').getByRole("button", { name: /close/i }).first().click().catch(() => {}); await page.waitForTimeout(800);

// 5. The field manual
await page.getByRole("button", { name: "Read", exact: true }).click(); await page.waitForTimeout(1500);
const man = page.getByRole("dialog", { name: "Field manual" });
check("manual opens on the contents: What's new and every chapter", (await man.getByRole("region", { name: "What's new" }).count()) === 1 && (await man.getByRole("navigation", { name: "Contents" }).getByRole("button").count()) === 24);
await page.screenshot({ path: "tests/browser/.run/sc/manual-contents.png" });
await man.getByLabel("Search the manual").fill("Ponzi"); await page.waitForTimeout(500);
const res = await man.getByLabel("Search results").innerText();
check("search finds the chapters that mention it", /The Exchange and hedge funds/.test(res) && /Ponzi/.test(res), res.slice(0, 300));
await man.getByLabel("Search results").getByRole("button").first().click(); await page.waitForTimeout(600);
const art = await man.innerText();
check("a chapter on its own screen: summary first, then the rules", /of 24/i.test(art) && /A stock market that moves all day/.test(art) && /Ponzi Pines Capital/.test(art), art.slice(0, 300));
await page.screenshot({ path: "tests/browser/.run/sc/manual-chapter.png" });
await man.getByRole("button", { name: /^Next/ }).click(); await page.waitForTimeout(400);
check("next chapter", /Critter/.test(await man.getByRole("article").getAttribute("aria-label")));
await man.getByRole("button", { name: "Back to the contents" }).click(); await page.waitForTimeout(400);
check("back to the contents", (await man.getByRole("navigation", { name: "Contents" }).count()) === 1 || (await man.getByLabel("Search results").count()) === 1);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
