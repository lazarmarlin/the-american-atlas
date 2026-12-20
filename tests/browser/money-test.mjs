import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { city: "Rhinelander" } }) }));
await ctx.route(/_serverFn\//, (route) => {
  const u = route.request().url();
  const fn = Buffer.from((u.split("/_serverFn/")[1] || "").split("?")[0], "base64").toString();
  if (!/mySpecimens/.test(fn) || !u.includes("?")) return route.continue();
  const [base] = u.split("?");
  const payload = '{"t":{"t":10,"i":0,"p":{"k":["data","context"],"v":[{"t":10,"i":1,"p":{"k":["lab"],"v":[{"t":2,"s":2}]},"o":0},{"t":11,"i":2,"p":{"k":["bearerToken"],"v":[{"t":2,"s":1}]},"o":0}]},"o":0},"f":127,"m":[]}';
  return route.continue({ url: base + "?payload=" + encodeURIComponent(payload) });
});
// Lab catches (the test's) show up as your photos.
await ctx.route(/_serverFn\//, (route) => {
  const u = route.request().url();
  const fn = Buffer.from((u.split("/_serverFn/")[1] || "").split("?")[0], "base64").toString();
  if (!/mySpecimens/.test(fn) || !u.includes("?")) return route.continue();
  const [base] = u.split("?");
  const payload = '{"t":{"t":10,"i":0,"p":{"k":["data","context"],"v":[{"t":10,"i":1,"p":{"k":["lab"],"v":[{"t":2,"s":2}]},"o":0},{"t":11,"i":2,"p":{"k":["bearerToken"],"v":[{"t":2,"s":1}]},"o":0}]},"o":0},"f":127,"m":[]}';
  return route.continue({ url: base + "?payload=" + encodeURIComponent(payload) });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Seller" }) }), `mo-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const B = "/src/lib/bounty.ts";
const call = (fn, data) => page.evaluate(async ([B, fn, data]) => { try { const m = await import(B); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [B, fn, data]);
let w = (await call("myWallet")).ok;
check("start: $0 and 3 rolls (36 shots)", w.cash === 0 && w.film === 36, w);
check("film price in range", w.filmBuy >= 5 && w.filmBuy <= 16 && w.filmSell < w.filmBuy && w.filmChart.length === 14, w);
let r = (await call("spendFilm")).ok;
check("a shot uses film", r.film === 35, r);
// Three bigfoot photos (lab), two clear
const ids = await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const { filePhoto } = await import("/src/lib/bounty.ts");
  const c = document.createElement("canvas"); c.width = 720; c.height = 900; const g = c.getContext("2d");
  const out = [];
  for (let k = 0; k < 3; k++) {
    const sp = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat, lon, county: "Oneida" } });
    g.fillStyle = ["#553", "#335", "#535"][k]; g.fillRect(0, 0, 720, 900);
    const clear = k !== 2;
    await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg"), clear, odds: 20, at: Date.now(), shot: { clarity: 1.4, framing: 0.9, lens: true } });
    await filePhoto({ data: { id: sp.id, clear, clarity: 1.4, framing: 0.9, lens: true } });
    out.push(sp.id);
  }
  return out;
}, [HOME.lat, HOME.lon]);
let o = (await call("photoOffers", { id: ids[0], clear: true, state: "WI" })).ok;
check("offers: Bureau and the paper", o.bureau?.amount > 0 && o.paper?.amount >= o.bureau.amount, o);
check("hidden quality never sent", !JSON.stringify(o).includes("quality"), o);
o = (await call("photoOffers", { id: ids[2], clear: false, state: "WI" })).ok;
check("blurry: paper says no", !o.paper && /clear/.test(o.paperNote), o);
const lie = (await call("photoOffers", { id: ids[2], clear: true, state: "WI" })).ok;
check("can't relabel a filed blurry photo as clear", !lie.paper && lie.bureau.amount === o.bureau.amount, lie);
r = (await call("sellPhoto", { id: ids[0], clear: true, state: "WI", to: "paper", paper: "The Rhinelander Rambler" })).ok;
check("sold to the paper", r?.amount > 0 && r.to === "The Rhinelander Rambler" && r.cash === r.amount, r);
const first = r.amount;
let e = await call("sellPhoto", { id: ids[0], clear: true, state: "WI", to: "bureau" });
check("can't sell twice", /already sold/.test(e.err), e);
e = await call("sellPhoto", { id: ids[1], clear: true, state: "WI", to: "paper", paper: "x" });
check("paper: one a day", /already bought/.test(e.err ?? ""), e);
r = (await call("sellPhoto", { id: ids[2], clear: false, state: "WI", to: "bureau" })).ok;
check("sold blurry to the Bureau", r?.amount >= 1 && r.cash === first + r.amount, r);
w = (await call("myWallet")).ok;
check("paper wait shown", w.paperAt > Date.now(), w);
// Film market
const before = w;
if (w.cash >= w.filmBuy) {
  w = (await call("buyFilm", { rolls: 1 })).ok;
  check("buy a roll", w.film === before.film + 12 && w.cash === before.cash - before.filmBuy, w);
} else console.log("(skip buy: cash", w.cash, "price", w.filmBuy, ")");
const b2 = w;
w = (await call("sellFilm", { rolls: 1 })).ok;
check("sell a roll back", w.film === b2.film - 12 && w.cash === b2.cash + b2.filmSell, w);
e = await call("sellFilm", { rolls: 20 });
check("can't sell film you don't have", /whole rolls/.test(e.err), e);
// UI: viewer of the clear unsold photo (ids[1])
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1200);
await page.evaluate(async () => (await import("/src/components/hunt-money.tsx")).openMoney("friends")); await page.waitForTimeout(2500);
// Sold on the server (not through the phone's viewer): opening Sell keeps the receipt.
for (let k = 0; k < 3; k++) {
  await page.getByRole("button", { name: "Bigfoot photo", exact: true }).first().click(); await page.waitForTimeout(800);
  const t = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Bigfoot photo"]')?.innerText ?? "");
  if (/Sell\n|Sell$/m.test(t) && !/SOLD|Sold to/.test(t)) { await page.getByRole("button", { name: "Sell" }).click(); await page.waitForTimeout(1500); }
  const t2 = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Bigfoot photo"]')?.innerText ?? "");
  if (/The Bureau/.test(t2) && !/SOLD|Sold to/.test(t2)) break;
  await page.getByRole("button", { name: "Close" }).last().click(); await page.waitForTimeout(600);
}
await page.screenshot({ path: "tests/browser/.run/sc/sell-offers.png" });
const vt = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Bigfoot photo"]')?.innerText ?? "");
check("offer panel: Bureau price, paper note", /The Bureau/.test(vt) && /already bought/.test(vt), vt);
await page.getByRole("button", { name: /The Bureau/ }).click(); await page.waitForTimeout(1500);
const vt2 = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Bigfoot photo"]')?.innerText ?? "");
check("after selling: the receipt", /Sold to The Bureau/.test(vt2), vt2);
await page.screenshot({ path: "tests/browser/.run/sc/sold.png" });
await page.getByRole("button", { name: "Close" }).last().click(); await page.waitForTimeout(500);
await page.keyboard.press("Escape").catch(() => {});
// Bag money tab
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1200);
await page.evaluate(async () => (await import("/src/components/hunt-money.tsx")).openMoney("wallet")); await page.waitForTimeout(1500);
await page.screenshot({ path: "tests/browser/.run/sc/money-tab.png" });
const mt = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "");
check("money tab: cash, film, market", /Bounty Bucks/i.test(mt) && /Film market/i.test(mt) && /Buy a roll/.test(mt), mt);
// Out of film -> coupon
for (let i = 0; i < 40; i++) await call("spendFilm");
w = (await call("myWallet")).ok;
check("out of film", w.film === 0, w);
if (w.cash < w.filmBuy) {
  check("coupon offered when broke", w.coupon === true, w);
  w = (await call("claimCoupon")).ok;
  check("coupon: a free roll", w.film === 12 && !w.coupon, w);
  e = await call("claimCoupon");
  check("coupon only once", /No coupon/.test(e.err), e);
} else console.log("(cash covers a roll; coupon not offered:", w.coupon, ")");
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
