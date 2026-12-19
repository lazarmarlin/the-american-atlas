// Kit wear and model years: a catch filed wears your kit; worn or old kit works worse; this season's model of
// the same brand can replace an old one (which goes in your spares), and spares go up on Squatchslist.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
const P = await ctx.newPage(); const errs = []; P.on("pageerror", (e) => errs.push(e.message));
await P.goto(BASE + "/"); await P.waitForTimeout(3000);
await P.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Kit" }) }), `kit-${Date.now()}@test.dev`);
await P.goto(BASE + "/"); await P.waitForTimeout(3500);
await P.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => P.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const B = "/src/lib/bounty.ts";
await call(B, "devCash", { cash: 2000 });
let r = await call(B, "buyBranded", { item: "kit:tripod", brand: "wobbleton", shop: "ridgeway" });
check("bought a Wobbleton tripod", r.ok?.kit?.includes("tripod"), r);
const life0 = r.ok.kitLife?.tripod;
check("it's this season's model, unused", life0 && life0.uses === 0 && life0.brand === "wobbleton", r.ok.kitLife);
// Two catches filed: two uses.
await P.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { filePhoto } = await import("/src/lib/bounty.ts");
  for (const kind of ["mothman", "bigfoot"]) {
    const sp = await catchCryptid({ data: { lab: true, kind, lat, lon, county: "Oneida" } });
    await filePhoto({ data: { id: sp.id, clear: false } });
  }
}, [HOME.lat, HOME.lon]);
r = await call(B, "myWallet");
check("each catch filed wears it", r.ok.kitLife.tripod.uses === 2, r.ok.kitLife);
// How well it works: new vs worn out vs two seasons old.
const x = await P.evaluate(async () => {
  const k = await import("/src/lib/kit-life.ts");
  const s = k.seasonOf();
  return { fresh: k.kitLifeX({ model: s, uses: 0, brand: "wobbleton" }, s), worn: k.kitLifeX({ model: s, uses: 999, brand: "wobbleton" }, s), old: k.kitLifeX({ model: s - 2, uses: 0, brand: "wobbleton" }, s), tough: k.lifeOf("probably"), flimsy: k.lifeOf("cheapskate"), name: k.modelName(s) };
});
check("worn out: three quarters; two seasons old: 86%; tough brands last longer", x.fresh === 1 && x.worn === 0.75 && Math.abs(x.old - 0.86) < 1e-9 && x.tough > 90 && x.flimsy < 90, x);
check("a model has a season's name", /^(Winter|Spring|Summer|Fall) 20\d\d$/.test(x.name), x);
// Same brand again: not while it's this season's.
r = await call(B, "buyBranded", { item: "kit:tripod", brand: "wobbleton", shop: "ridgeway" });
check("can't buy this season's again", /already have this season's/.test(r.err ?? ""), r);
// Make it last season's: now you can trade up, and the old one's a spare.
await call(B, "devKitLife", { kind: "tripod", back: 1, uses: 40 });
r = await call(B, "buyBranded", { item: "kit:tripod", brand: "wobbleton", shop: "ridgeway" });
check("an old model: this season's replaces it, fresh", r.ok?.kitLife?.tripod?.uses === 0 && r.ok.kitLife.tripod.model === life0.model, r.err ?? r.ok?.kitLife);
const spares = await call("/src/lib/brand-life.ts", "brandDesk");
const spare = JSON.stringify(spares.ok ?? spares).match(/spare:tripod:wobbleton/);
check("the old one went in your spares", Boolean(spare), JSON.stringify(spares).slice(0, 300));
// The shop shows it.
await P.goto(BASE + "/"); await P.waitForTimeout(3000);
await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await P.getByRole("button", { name: "Cryptid Hunt" }).click(); await P.waitForTimeout(2500);
const g = P.getByRole("dialog", { name: /Delivery System/ }); if (await g.count()) await g.getByRole("button").last().click();
await P.getByRole("button", { name: "Basecamp" }).click(); await P.waitForTimeout(600);
await P.getByRole("tab", { name: "Money" }).click(); await P.waitForTimeout(600);
await P.getByRole("tab", { name: /Shops/ }).click(); await P.waitForTimeout(1500);
await P.screenshot({ path: "tests/browser/.run/sc/kit-life-shop.png", fullPage: false });
const t = await P.evaluate(() => document.body.innerText);
check("the shop shows your tripod's model and what's left", /Yours: (Winter|Spring|Summer|Fall) 20\d\d model · 100% left/.test(t), t.slice(t.indexOf("Wobbleton") - 50, t.indexOf("Wobbleton") + 300));
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
