import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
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
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Counter" }) }), `ct-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const B = "/src/lib/bounty.ts";
const call = (fn, data) => page.evaluate(async ([B, fn, data]) => { try { const m = await import(B); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [B, fn, data]);
const ids = await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto, } = await import("/src/lib/hunt-photos.ts");
  const { filePhoto, sellPhoto } = await import("/src/lib/bounty.ts");
  const { rememberFix } = await import("/src/lib/nearby.ts");
  rememberFix({ lat, lon, t: Date.now() });
  const c = document.createElement("canvas"); c.width = 600; c.height = 800; const g = c.getContext("2d"); g.fillStyle = "#454"; g.fillRect(0, 0, 600, 800);
  const out = [];
  for (const kind of ["mothman", "bigfoot", "bigfoot"]) {
    const sp = await catchCryptid({ data: { lab: true, kind, lat, lon, county: "Oneida" } });
    await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg"), clear: true, odds: 20, at: Date.now() });
    await filePhoto({ data: { id: sp.id, clear: true } });
    out.push(sp.id);
  }
  await sellPhoto({ data: { id: out[0], clear: true, state: "WI", to: "paper", paper: "Rambler" } });
  return out;
}, [HOME.lat, HOME.lon]);
let c = (await call("nearCounter", HOME)).ok;
check("at Walgreens (the chain), not the family pharmacy", c?.name === "Walgreens" && !c.usedToday, c);
const far = (await call("nearCounter", { lat: HOME.lat + 0.1, lon: HOME.lon })).ok;
check("nowhere near a counter: none", far === null, far);
const w0 = (await call("myWallet")).ok.cash;
let r = (await call("touchUp", { ...HOME, id: ids[1], clear: true })).ok;
check("touched up: $3", r?.counter === "Walgreens" && r.cash === w0 - 3, r);
let card = (await call("photoCard", { id: ids[1], clear: true })).ok;
check("enhanced 2-5", card.enhanced >= 2 && card.enhanced <= 5, card);
let e = await call("touchUp", { ...HOME, id: ids[2], clear: true });
check("once per counter a day", /already did one/.test(e.err ?? ""), e);
e = await call("touchUp", { lat: HOME.lat + 0.1, lon: HOME.lon, id: ids[2], clear: true });
check("must be at a counter", /not at a photo counter/.test(e.err ?? ""), e);
await call("sendForGrading", { id: ids[1], clear: true, express: true });
await call("devFinishGrading", { id: ids[1] });
const o = (await call("photoOffers", { id: ids[1], clear: true, state: "WI" })).ok;
check("graded + enhanced: buyers knock some off", o.bureau.parts.some((p) => /Enhanced/.test(p)), o.bureau);
// UI: the counter button in the grade panel (ids[2])
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1200);
await page.evaluate(async () => (await import("/src/components/hunt-money.tsx")).openMoney("friends")); await page.waitForTimeout(2500);
let found = false;
for (let k = 0; k < 2 && !found; k++) {
  await page.getByRole("button", { name: "Bigfoot photo", exact: true }).nth(k).click(); await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Grade" }).click(); await page.waitForTimeout(2500);
  const t = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Bigfoot photo"]')?.innerText ?? "");
  if (/Walgreens/.test(t)) { found = true; check("counter button: done for today", /done for today/.test(t), t); await page.screenshot({ path: "tests/browser/.run/sc/counter.png" }); }
  await page.getByRole("button", { name: "Close" }).last().click(); await page.waitForTimeout(500);
}
check("viewer shows the counter", found);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
