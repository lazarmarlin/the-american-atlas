// Everything I own: one screen with money, gear, kit, food, pets, furniture, photos, spares, waiting and listed;
// values where there's a price; each section's button goes to its own screen.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
const P = await ctx.newPage(); const errs = []; P.on("pageerror", (e) => errs.push(e.message));
await P.goto(BASE + "/"); await P.waitForTimeout(3000);
await P.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Owner" }) }), `own-${Date.now()}@test.dev`);
await P.goto(BASE + "/"); await P.waitForTimeout(3500);
await P.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => P.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const B = "/src/lib/bounty.ts";
// Stuff: cash, a tripod, a pet, a catch with a photo, film listed on Squatchslist.
await call(B, "devCash", { cash: 3000, film: 24 });
await call(B, "buyBranded", { item: "kit:tripod", brand: "wobbleton", shop: "ridgeway" });
const pet = await call("/src/lib/pets.ts", "adoptPet", { species: "cat" });
await P.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { filePhoto } = await import("/src/lib/bounty.ts");
  const sp = await catchCryptid({ data: { lab: true, kind: "mothman", lat, lon, county: "Oneida" } });
  await filePhoto({ data: { id: sp.id, clear: true } });
}, [HOME.lat, HOME.lon]);
await call(B, "listFilm", { rolls: 1, price: 9 });
const extras = await call("/src/lib/owned.ts", "myOwnedExtras");
check("the server's part: photos, catches, listings", extras.ok?.photos?.total === 1 && extras.ok.photos.clear === 1 && extras.ok.catches === 1 && extras.ok.listings.some((l) => /roll of film/.test(l.title)), extras);
// The screen.
await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await P.getByRole("button", { name: "Cryptid Hunt" }).click(); await P.waitForTimeout(2500);
const g = P.getByRole("dialog", { name: /Delivery System/ }); if (await g.count()) await g.getByRole("button").last().click();
await P.getByRole("button", { name: "Basecamp" }).click(); await P.waitForTimeout(800);
await P.getByRole("button", { name: /Everything I own/ }).click(); await P.waitForTimeout(3500);
const dlg = P.getByRole("dialog", { name: "Everything I own" });
await P.screenshot({ path: "tests/browser/.run/sc/owned-1.png" });
const t = await dlg.innerText();
check("no emoji anywhere on it", !/\p{Extended_Pictographic}/u.test(t), (t.match(/\p{Extended_Pictographic}/gu) ?? []).join(" "));
check("money: cash and film, with a total worth", /Bounty Bucks/.test(t) && /Film/.test(t) && /Worth about \$[\d,]+ today/.test(t), t.slice(0, 400));
check("kit: the Wobbleton tripod, its model and wear", /Wobbleton.*tripod/i.test(t) && /model · \d+% left/.test(t), t);
check("pets: " + (pet.ok ? "the cat" : "(adopt failed: " + pet.err + ")"), !pet.ok || /level 1/.test(t), t);
check("catches & photos", /Catches/.test(t) && /Photos you hold/.test(t) && /1 clear/.test(t), t);
check("waiting & listed: the film on Squatchslist", /Up on Squatchslist · asking \$9/.test(t), t);
await dlg.evaluate((el) => el.querySelector(".overflow-y-auto")?.scrollTo(0, 99999)); await P.waitForTimeout(300);
await P.screenshot({ path: "tests/browser/.run/sc/owned-2.png" });
// Its buttons go places.
await dlg.getByRole("region", { name: "Kit" }).getByRole("button", { name: /Shops/ }).click(); await P.waitForTimeout(1500);
const sel = await P.evaluate(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((x) => x.textContent.trim()));
check("Kit › goes to Money › Shops (and the screen closes)", !(await P.getByRole("dialog", { name: "Everything I own" }).count()) && sel.some((s) => /Shops/.test(s)), sel);
// Back (the back swipe) from there: Everything I own again; back once more closes it.
await P.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await P.waitForTimeout(1200);
check("back from there returns to Everything I own", (await P.getByRole("dialog", { name: "Everything I own" }).count()) === 1);
await P.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await P.waitForTimeout(800);
check("back again closes it (Basecamp still open)", !(await P.getByRole("dialog", { name: "Everything I own" }).count()) && (await P.getByRole("tab", { name: "Bag" }).count()) === 1);
await P.getByRole("tab", { name: "Bag" }).click(); await P.waitForTimeout(500);
await P.getByRole("button", { name: /Everything I own/ }).click(); await P.waitForTimeout(2500);
await P.getByRole("dialog", { name: "Everything I own" }).getByRole("region", { name: "Waiting & listed" }).getByRole("button", { name: /Squatchslist/ }).click(); await P.waitForTimeout(2000);
check("Waiting & listed › goes to Squatchslist", (await P.getByLabel("Squatchslist", { exact: true }).count()) === 1);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
