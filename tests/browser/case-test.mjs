import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
  await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { city: "Rhinelander" } }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const B = "/src/lib/bounty.ts";
const A = await person("ann"), Bo = await person("bob");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await Bo.call("/src/lib/friends.ts", "acceptFriend", { code });
const ids = await A.page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const { filePhoto, sellPhoto } = await import("/src/lib/bounty.ts");
  const c = document.createElement("canvas"); c.width = 600; c.height = 800; const g = c.getContext("2d"); g.fillStyle = "#735"; g.fillRect(0, 0, 600, 800);
  const out = [];
  for (const kind of ["mothman", "bigfoot", "bigfoot"]) {
    const sp = await catchCryptid({ data: { lab: true, kind, lat, lon, county: "Oneida" } });
    await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg"), clear: true, odds: 20, at: Date.now() });
    await filePhoto({ data: { id: sp.id, clear: true } });
    out.push({ id: sp.id, url: c.toDataURL("image/jpeg") });
  }
  await sellPhoto({ data: { id: out[0].id, clear: true, state: "WI", to: "paper", paper: "x" } });
  await sellPhoto({ data: { id: out[2].id, clear: true, state: "WI", to: "bureau" } });
  return out;
}, [HOME.lat, HOME.lon]);
let e = await A.call(B, "showInCase", { id: ids[1].id, clear: true, image: ids[1].url, thumb: ids[1].url });
check("ungraded can't go in the case", /Only graded/.test(e.err ?? ""), e);
await A.call(B, "sendForGrading", { id: ids[1].id, clear: true });
await A.call(B, "devFinishGrading", { id: ids[1].id });
let r = await A.call(B, "showInCase", { id: ids[1].id, clear: true, image: ids[1].url, thumb: ids[1].url });
check("graded: in the case", r.ok?.shown === true, r);
let w = (await A.call(B, "myWallet")).ok;
e = await A.call(B, "setSlabLook", { look: "gold" });
check("can't use a label you didn't buy", /Buy that/.test(e.err ?? ""), e);
if (w.cash >= 60) {
  w = (await A.call(B, "buyItem", { item: "look:gold" })).ok;
  check("bought gold foil", w?.looks.includes("gold"), w);
  w = (await A.call(B, "setSlabLook", { look: "gold" })).ok;
  check("using gold foil", w?.slabLook === "gold", w);
} else console.log("(skip gold: cash", w.cash, ")");
const dc = (await Bo.call(B, "displayCase", { friendId: (await Bo.call("/src/lib/friends.ts", "listFriends")).ok[0].id })).ok;
check("Bob sees Ann's case", dc.slabs.length === 1 && /^CAB/.test(dc.slabs[0].label), dc);
const idx = await A.page.evaluate(async () => { const m = await import("/src/lib/photo-market.ts"); const d = m.marketDay(); return { now: m.cryptidIndex(d), hist: m.indexHistory(d), line: m.analystLine(d), mv: m.movers(d) }; });
check("Cryptid Index ~70-150 and moving", idx.now > 60 && idx.now < 160 && new Set(idx.hist).size > 5, idx);
console.log("   ", idx.now, idx.line);
// UI: Bob opens Ann's friend page
await Bo.page.getByRole("button", { name: /Friends/ }).first().click().catch(() => {});
await Bo.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith("Friends") && b.getAttribute("aria-pressed") !== null)?.click()); await Bo.page.waitForTimeout(2500);
await Bo.page.getByText("ann", { exact: true }).first().click(); await Bo.page.waitForTimeout(3000);
const ft = await Bo.page.evaluate(() => document.body.innerText);
check("friend page: display case", /display case/i.test(ft), ft.slice(0, 300));
await Bo.page.getByText(/display case/i).first().scrollIntoViewIfNeeded().catch(() => {});
await Bo.page.screenshot({ path: "tests/browser/.run/sc/case.png" });
// Ann's money tab index
await A.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await A.page.getByRole("button", { name: "Cryptid Hunt" }).click(); await A.page.waitForTimeout(4000);
await A.page.getByRole("button", { name: "Basecamp" }).click(); await A.page.waitForTimeout(800);
await A.page.getByRole("tab", { name: "Money" }).click(); await A.page.waitForTimeout(2000);
await A.page.evaluate(async ([v, s]) => (await import("/src/components/hunt-money.tsx")).openMoney(v, s ?? undefined), ["markets", "index"]); await A.page.waitForTimeout(1500);
await A.page.screenshot({ path: "tests/browser/.run/sc/index.png" });
let mt = await A.page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "");
await A.page.evaluate(async ([v, s]) => (await import("/src/components/hunt-money.tsx")).openMoney(v, s ?? undefined), ["shops", "gear"]); await A.page.waitForTimeout(1500);
mt += await A.page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "");
check("money tab: Cryptid Index + label picker", /CRYX/i.test(mt) && /slab label/i.test(mt), mt.slice(0, 500));
check("no page errors", !A.errs.length && !Bo.errs.length, [...A.errs, ...Bo.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
