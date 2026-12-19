import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
// Pure rules first
const r = await page.evaluate(async () => {
  const s = await import("/src/lib/station.ts"); const R = await import("/src/lib/research.ts");
  const res = R.researchBoosts(["spoor", "steady", "watch"], { tripod: true, nightWatch: false });
  const res2 = R.researchBoosts(["steady", "watch"], { tripod: false, nightWatch: true });
  return {
    res, res2,
    noPet: s.boostOf({ species: null, strength: 0, research: { bat: 0.8 } }, "bat"),
    weakPet: s.boostOf({ species: "bat", strength: 0.5, research: { bat: 0.8 } }, "bat"),
    strongPet: s.boostOf({ species: "bat", strength: 1.4, research: { bat: 0.8 } }, "bat"),
    order: R.canLearn("notes", [], 10, 99), level: R.canLearn("mastery", ["spoor", "notes", "watch"], 5, 99), poor: R.canLearn("spoor", [], 1, 2),
  };
});
console.log("  ", JSON.stringify(r));
check("no pet: research gives its boost", r.noPet === 0.8);
check("doesn't stack: a weaker pet → research; a stronger pet → the pet", r.weakPet === 0.8 && r.strongPet === 1.4);
check("tripod owned: Steady hands gives an extra shot instead", r.res.possum === 1 && !r.res.tortoise);
check("Night Watch set out: Night watch helps night photos instead", r.res2.cat > 0 && !r.res2.owl && r.res2.tortoise > 0);
check("in order, level 8 for capstones, enough points", /Spoor reading first/.test(r.order) && /level 8/.test(r.level) && /need 5/.test(r.poor));
// Server
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Scholar" }) }), `rs-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (fn, data, mod = "/src/lib/research-api.ts") => page.evaluate(async ([fn, data, mod]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) } } }, [fn, data, mod]);
await page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); const kinds = ["mothman", "jersey-devil", "bigfoot", "chupacabra", "skunk-ape", "fouke-monster", "dover-demon", "wendigo", "mothman", "bigfoot", "chupacabra", "jersey-devil"]; for (const k of kinds) { try { const sp = await catchCryptid({ data: { lab: true, kind: k, lat: 45 + Math.random(), lon: -89, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); } catch {} } });
let v = (await call("myResearch")).ok;
console.log("   points", v.points, JSON.stringify(v.from));
check("points from what you did (clear photos, jars)", v.points === Math.floor(v.from.clear / 2) + v.from.jars * 2 && v.points >= 5, v);
const price0 = (await call("myWallet", undefined, "/src/lib/bounty.ts")).ok.prices["kit:tripod"];
check("can't skip ahead", /Haggling first/.test((await call("learnResearch", { id: "cookbook" })).err ?? ""));
v = (await call("learnResearch", { id: "haggle" })).ok;
check("learn Haggling: 5 points spent", v.have.includes("haggle") && v.points === v.earned - 5, v);
const price1 = (await call("myWallet", undefined, "/src/lib/bounty.ts")).ok.prices["kit:tripod"];
check("outfitters 8% off", price1 === Math.max(1, Math.round(price0 * 0.92)) || Math.abs(price1 - price0 * 0.92) <= 1, [price0, price1]);
check("again: refused", /already/.test((await call("learnResearch", { id: "haggle" })).err ?? ""));
// UI
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Station" }).click(); await page.waitForTimeout(2500);
await page.evaluate(async ([v, s]) => (await import("/src/components/screen-tabs.tsx")).goToScreen("station", v, s ?? undefined), ["research", null]); await page.waitForTimeout(1500);
const tree = page.getByRole("region", { name: "Bureau research" }); await tree.getByRole("button", { name: /Bureau research/ }).click(); await page.waitForTimeout(300);
await tree.scrollIntoViewIfNeeded();
const t = await tree.innerText();
check("tree shows points, three branches, Haggling learned", /points/.test(t) && /Tracking/.test(t) && /Photography/.test(t) && /Field work/.test(t) && (await tree.getByLabel("Learned").count()) === 1, t.slice(0, 300));
await tree.screenshot({ path: "tests/browser/.run/sc/research.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
