import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Faker" }) }), `hx-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (fn, data) => page.evaluate(async ([fn, data]) => { try { const m = await import("/src/lib/bounty.ts"); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [fn, data]);
// cash: sell a clear legendary-ish photo
await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { filePhoto, sellPhoto } = await import("/src/lib/bounty.ts");
  for (const k of ["bigfoot-bluff-creek", "mothman"]) {
    const sp = await catchCryptid({ data: { lab: true, kind: k, lat, lon, county: "Oneida" } }).catch(() => catchCryptid({ data: { lab: true, kind: "bigfoot", lat, lon, county: "Oneida" } }));
    await filePhoto({ data: { id: sp.id, clear: true } });
    await sellPhoto({ data: { id: sp.id, clear: true, state: "WI", to: k === "mothman" ? "paper" : "bureau", paper: "x" } });
  }
}, [HOME.lat, HOME.lon]);
let w = (await call("myWallet")).ok;
check("starts at 50 credibility (+2 honest sales)", w.cred === 52, w.cred);
let e = await call("createHoax", { kind: "bigfoot" });
check("no costume: no hoax", /costume/.test(e.err ?? ""), e);
const ids = [];
let caught = 0, sold = 0;
for (let i = 0; i < 6; i++) {
  w = (await call("buyItem", { item: "kit:costume" })).ok ?? w;
  const h = (await call("createHoax", { kind: "mothman" })).ok;
  if (!h) { console.log("   (out of cash after", i, ")"); break; }
  await call("filePhoto", { id: h.id, clear: true, clarity: 1.5, framing: 0.9, lens: false });
  ids.push(h.id);
}
check("costume used up each time", !(await call("myWallet")).ok.kit.includes("costume"), "");
const o = (await call("photoOffers", { id: ids[0], clear: true, state: "WI" })).ok;
check("offers never say it's staged", o && !("hoax" in o) && o.bureau.amount > 0, o);
const col = (await call("myCollection")).ok;
check("staged photos in your collection", col.filter((c) => c.staged).length === ids.length, col.length);
for (const id of ids.slice(0, -1)) {
  const r = (await call("sellPhoto", { id, clear: true, state: "WI", to: "bureau" })).ok;
  if (r?.caught) caught++; else if (r) sold++;
}
console.log(`    Bureau: ${sold} sold, ${caught} caught (1 in 4 expected)`);
w = (await call("myWallet")).ok;
check("credibility: -15 per catch, no bonus for hoax sales", w.cred === Math.max(0, 52 - 15 * caught), [w.cred, caught]);
// Grading the last one: graders catch 3 in 5; force-check outcome label
const last = ids.at(-1);
await call("sendForGrading", { id: last, clear: true, express: true });
await call("devFinishGrading", { id: last });
const card = (await call("photoCard", { id: last, clear: true })).ok;
console.log("    graded:", card.label);
const o2 = (await call("photoOffers", { id: last, clear: true, state: "WI" })).ok;
check("graded as HOAX → exposed, unsellable; else a normal grade", card.grade === 0 ? /HOAX/.test(card.label) && /hoax/i.test(o2.notForSale ?? "") : card.grade >= 1, [card, o2?.notForSale]);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
