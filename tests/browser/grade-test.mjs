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
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Grader" }) }), `gr-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const B = "/src/lib/bounty.ts";
const call = (fn, data) => page.evaluate(async ([B, fn, data]) => { try { const m = await import(B); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [B, fn, data]);
const ids = await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const { filePhoto, sellPhoto } = await import("/src/lib/bounty.ts");
  const c = document.createElement("canvas"); c.width = 600; c.height = 800; const g = c.getContext("2d");
  const out = [];
  for (const kind of ["bigfoot", "bigfoot", "mothman"]) {
    const sp = await catchCryptid({ data: { lab: true, kind, lat, lon, county: "Oneida" } });
    g.fillStyle = "#454"; g.fillRect(0, 0, 600, 800);
    await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg"), clear: true, odds: 20, at: Date.now() });
    await filePhoto({ data: { id: sp.id, clear: true, clarity: 1.6, framing: 1, lens: true } });
    out.push(sp.id);
  }
  await sellPhoto({ data: { id: out[2], clear: true, state: "WI", to: "paper", paper: "Rambler" } }); // cash for fees
  return out;
}, [HOME.lat, HOME.lon]);
let card = (await call("photoCard", { id: ids[0], clear: true })).ok;
check("card: ungraded, fee by tier", card.grade === null && card.fee > 0 && card.expressFee === card.fee * 3, card);
const raw = (await call("photoOffers", { id: ids[0], clear: true, state: "WI" })).ok.bureau.amount;
card = (await call("sendForGrading", { id: ids[0], clear: true, express: true })).ok;
check("sent express: at the Bureau, no grade yet", card.readyAt > Date.now() && card.grade === null, card);
let o = (await call("photoOffers", { id: ids[0], clear: true, state: "WI" })).ok;
check("can't sell while it's being graded", /being graded/.test(o.notForSale ?? ""), o);
let e = await call("sendForGrading", { id: ids[0], clear: true });
check("can't send twice", /already at the Bureau/.test(e.err ?? ""), e);
await call("devFinishGrading", { id: ids[0] });
card = (await call("photoCard", { id: ids[0], clear: true })).ok;
check("back: a grade and a label", card.grade >= 1 && card.grade <= 10 && /^CAB \d/.test(card.label), card);
console.log("    graded", card.label, "(raw was $" + raw + ")");
o = (await call("photoOffers", { id: ids[0], clear: true, state: "WI" })).ok;
check("priced by its grade", o.bureau.parts.some((p) => p.startsWith("CAB")), o.bureau);
console.log("    graded price $" + o.bureau.amount);
const c2 = (await call("crackSlab", { id: ids[0], clear: true })).ok;
check("crack: raw again", c2.grade === null && c2.cracks === 1, c2);
// Grade distribution sanity
const dist = await page.evaluate(async () => { const { gradeFrom } = await import("/src/lib/photo-market.ts"); const out = {}; for (const q of [20, 60, 80, 95, 100]) { const gs = []; for (let i = 0; i < 400; i++) gs.push(gradeFrom(q, 0, Math.random)); out[q] = [Math.min(...gs), (gs.reduce((a, b) => a + b) / gs.length).toFixed(1), Math.max(...gs)]; } out.enh = Math.max(...Array.from({ length: 400 }, () => gradeFrom(100, 5, Math.random))); return out; });
console.log("    grades by quality [min, avg, max]:", JSON.stringify(dist));
check("touched-up photos never get a 10", dist.enh <= 9.5, dist);
// UI
await call("sendForGrading", { id: ids[1], clear: true, express: true });
await call("devFinishGrading", { id: ids[1] });
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1200);
await page.evaluate(async () => (await import("/src/components/hunt-money.tsx")).openMoney("friends")); await page.waitForTimeout(2500);
for (let k = 0; k < 2; k++) {
  await page.getByRole("button", { name: "Bigfoot photo", exact: true }).nth(k).click(); await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Grade" }).click(); await page.waitForTimeout(1500);
  const t = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Bigfoot photo"]')?.innerText ?? "");
  if (/Graded CAB/.test(t)) { check("viewer: graded slab", /Crack the slab/.test(t), t); await page.screenshot({ path: "tests/browser/.run/sc/slab.png" }); }
  else { check("viewer: grading options", /Standard/.test(t) && /Express/.test(t), t); await page.screenshot({ path: "tests/browser/.run/sc/grade-options.png" }); }
  await page.getByRole("button", { name: "Close" }).last().click(); await page.waitForTimeout(500);
}
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
