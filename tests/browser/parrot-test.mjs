import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Polly's owner" }) }), `pp-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const B = "/src/lib/bounty.ts", P = "/src/lib/pets.ts";
await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { filePhoto, sellPhoto } = await import("/src/lib/bounty.ts");
  for (const k of ["mothman", "jersey-devil", "bigfoot", "chupacabra", "skunk-ape", "fouke-monster", "dover-demon", "wendigo"]) {
    try { const sp = await catchCryptid({ data: { lab: true, kind: k, lat, lon, county: "Oneida" } }); await filePhoto({ data: { id: sp.id, clear: true } }); await sellPhoto({ data: { id: sp.id, clear: true, state: "WI", to: "bureau" } }); } catch {}
  }
}, [HOME.lat, HOME.lon]);
let w = (await call(B, "myWallet")).ok;
console.log("cash", w.cash, "cred", w.cred);
const ad = await call(P, "adoptPet", { species: "parrot", name: "Captain" });
check("adopt a parrot", !ad.err, ad);
const cred0 = (await call(B, "myWallet")).ok.cred;
// An honest sale with a parrot: +2.
await page.evaluate(async ([lat, lon]) => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); const sp = await catchCryptid({ data: { lab: true, kind: "mothman", lat, lon, county: "Oneida" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "WI", to: "bureau" } }); }, [HOME.lat, HOME.lon]);
const cred1 = (await call(B, "myWallet")).ok.cred;
check("honest sale with a parrot: +2 credibility", cred1 === Math.min(100, cred0 + 2), [cred0, cred1]);
// Hoaxes: one that slips by earns +1; a caught one costs 15.
let soldH = 0, caughtH = 0, before = cred1;
for (let i = 0; i < 4; i++) {
  await call(B, "buyItem", { item: "kit:costume" });
  const h = (await call(B, "createHoax", { kind: "bigfoot" })).ok;
  if (!h) { console.log("   (out of cash after", i, ")"); break; }
  await call(B, "filePhoto", { id: h.id, clear: true, clarity: 1.5, framing: 0.9, lens: false });
  const r = (await call(B, "sellPhoto", { id: h.id, clear: true, state: "WI", to: "bureau" })).ok;
  if (r?.caught) caughtH++; else if (r) soldH++;
}
const cred2 = (await call(B, "myWallet")).ok.cred;
console.log(`   hoaxes: ${soldH} slipped by, ${caughtH} caught`);
check("hoaxes that slip by earn +1 each with a parrot", cred2 === Math.max(0, Math.min(100, before + soldH - 15 * caughtH)) || (caughtH && cred2 <= before), [before, cred2, soldH, caughtH]);
const buzz = (await call(B, "myHoaxBuzz")).ok;
check("hoax buzz: the ones that slipped by (up to 5)", buzz.length === Math.min(5, soldH) && buzz.every((b) => b.where === "bureau"), buzz);
check("last hoax is bigfoot", (await call(B, "myLastHoax")).ok === "bigfoot");
if (soldH) {
  // Critter, twenty minutes later (the page's clock moved on)
  const debate = await page.evaluate(async ([b]) => { const c = await import("/src/lib/critter.ts"); return c.hoaxDebate(b, b[0].at + 50 * 60_000, "Captain").map((p) => `${p.debate ?? "-"} @${p.who.handle}: ${p.text}`); }, [buzz]);
  check("Critter argues: real and fake, the parrot joins in", debate.some((d) => d.startsWith("real")) && debate.some((d) => d.startsWith("fake")) && debate.some((d) => /CaptainTheParrot.*REAL BIGFOOT/.test(d)), debate);
  console.log(debate.slice(0, 3).join("\n"));
}
// The room: the parrot flies and squawks
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Station" }).click(); await page.waitForTimeout(3500);
const sq = page.getByRole("status").filter({ hasText: /Squawk/ });
await page.waitForTimeout(500);
check("the parrot squawks your hoax", (await sq.count()) >= 1 && /Real Bigfoot/.test(await sq.first().innerText()), await sq.count());
await page.locator('[aria-label^="Your room"]').screenshot({ path: "tests/browser/.run/sc/parrot-room.png" });
// Critter tab shows the debate
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1000);
await page.getByRole("tab", { name: /Critter/ }).click(); await page.waitForTimeout(1500);
console.log("   debate posts so far:", (await page.getByText("the photo you sold").count()));
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
