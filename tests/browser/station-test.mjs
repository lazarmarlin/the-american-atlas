import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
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
await A.page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); for (const k of ["bigfoot", "mothman", "jersey-devil"]) { const sp = await catchCryptid({ data: { lab: true, kind: k, lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: k === "bigfoot" ? "paper" : "bureau", paper: "x" } }).catch(() => {}); } });
let w = (await A.call(B, "myWallet")).ok;
check("starts in a pup tent", w.station === "tent" && w.stations.join() === "tent", w.stations);
console.log("    cash", w.cash);
// The log cabin needs hunter level 3 now.
await A.call("/src/lib/hunt.ts", "devXp", { xp: 2000 });
const r = await A.call(B, "buyItem", { item: "station:cabin" });
check("buy a log cabin", r.ok?.stations.includes("cabin"), r.err);
w = (await A.call(B, "setStation", { station: "cabin" })).ok;
check("move in", w?.station === "cabin", w);
const e = await A.call(B, "setStation", { station: "lighthouse" });
check("can't use one you didn't buy", /Buy that/.test(e.err ?? ""), e);
const annId = (await Bo.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const st = (await Bo.call(B, "fieldStation", { friendId: annId })).ok;
check("Bob visits Ann's cabin", st?.look === "cabin" && st.name === "ann", st);
// UI: Ann's station
await A.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await A.page.getByRole("button", { name: "Cryptid Hunt" }).click(); await A.page.waitForTimeout(4000);
await A.page.getByRole("button", { name: "Basecamp" }).click(); await A.page.waitForTimeout(800);
await A.page.getByRole("tab", { name: "Station" }).click(); await A.page.waitForTimeout(2500);
await A.page.screenshot({ path: "tests/browser/.run/sc/station.png" });
const t = await A.page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "");
check("station: trophies + look", /Catches/.test(t) && /Log cabin/.test(t), t.slice(0, 300));
check("no page errors", !A.errs.length && !Bo.errs.length, [...A.errs, ...Bo.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
