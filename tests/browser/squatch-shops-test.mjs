// Squatchslist shops: furniture, pets with quirks, secret recipes (some work, some don't).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 500))); if (!ok) fails++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(2500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Shopper" }) }), `shop-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const S = "/src/lib/squatch-desk.ts";
await call("/src/lib/bounty.ts", "devCash", { cash: 3000 });

// A fresh day (so today's shop listings go up), and find one of each kind across a few days.
const day0 = await page.evaluate(async () => (await import("/src/lib/squatch.ts")).sqDay());
const found = {};
for (let d = 1; d <= 8 && Object.keys(found).length < 3; d++) {
  await call(S, "devSquatchClock", { at: (day0 + 50 + d) * 86_400_000 + 5 * 3_600_000 + 20 * 3_600_000 });
  for (const sec of ["furniture", "pets", "recipes"]) {
    if (found[sec]) continue;
    const b = await call(S, "sqBoard", { section: sec });
    const p = b.ok?.posts?.find((x) => x.npc && x.item);
    if (p) found[sec] = { p, at: (day0 + 50 + d) };
  }
}
check("the shops list furniture, pets and recipes", found.furniture && found.pets && found.recipes, Object.keys(found));
const sellers = new Set(Object.values(found).map((x) => x.p.who));
check("from the Squatchslist-only accounts", [...sellers].every((w) => /Ethel|Garage|Pawpaw|Dwayne|Marge|Chef|UncleRays/.test(w)), [...sellers]);
check("a pet's post says its quirk", /Quirk:/.test(found.pets?.p.detail ?? ""), found.pets?.p.detail);
// Nobody can post in the shop sections, and the shop doesn't sell their furniture.
const noPost = await call(S, "sqPost", { section: "pets", title: "my cat", body: "nice cat", item: "gear:binoculars", qty: 1, price: 5 });
check("players can't post in the shops' sections", /Only the shops/.test(noPost.err ?? ""), noPost);
const shopBuy = await call("/src/lib/pets.ts", "buyDecor", { id: "lava-lamp" });
check("the station shop won't sell Squatchslist furniture", /only on Squatchslist/.test(shopBuy.err ?? ""), shopBuy);

const buyAndPick = async (sec) => {
  const { p, at } = found[sec];
  await call(S, "devSquatchClock", { at: at * 86_400_000 + 5 * 3_600_000 + 20 * 3_600_000 });
  const b = await call(S, "sqBuy", { id: p.id });
  const again = await call(S, "sqBuy", { id: p.id });
  await call(S, "devSquatchClock", { at: at * 86_400_000 + 5 * 3_600_000 + 46 * 3_600_000 });
  const got = await call(S, "sqPickUp", {});
  return { p, b, again, got };
};
// Furniture into the room.
const f = await buyAndPick("furniture");
const den = await call("/src/lib/pets.ts", "myDen");
check("furniture: bought once, mailed, in your station", f.b.ok && f.again.err && den.ok?.owned?.includes(f.p.item.slice(6)), { b: f.b.err, again: f.again.err, got: f.got.ok?.note ?? f.got.err, owned: den.ok?.owned });
// A pet with its quirk.
const pt = await buyAndPick("pets");
const den2 = await call("/src/lib/pets.ts", "myDen");
const pet = den2.ok?.pets?.find((x) => x.quirk);
check("a pet: home at your station, quirk and all", pet && pt.got.ok?.note?.includes(pet.name), { got: pt.got.ok?.note ?? pt.got.err, pets: den2.ok?.pets });
const boost = await page.evaluate(async ([pet]) => { const s = await import("/src/lib/station.ts"); const q = s.QUIRKS[pet.quirk]; return { like: q.like, with: s.boostOf({ species: pet.species, strength: 1, quirk: pet.quirk }, q.like), without: s.boostOf({ species: pet.species, strength: 1 }, q.like) }; }, [pet]);
check("its quirk adds some of another kind's knack", boost.with > boost.without, boost);
// A recipe: learned, cookable.
const rc = await buyAndPick("recipes");
const bag = (await call("/src/lib/hunt.ts", "huntBag")).ok;
const rid = rc.p.item.slice(7);
check("a recipe: learned", bag.recipes.includes(rid), { got: rc.got.ok?.note ?? rc.got.err, recipes: bag.recipes });
await call(S, "devSquatchClock", { at: null });
const info = await page.evaluate(async (id) => (await import("/src/lib/hunt-recipes.ts")).secretById.get(id), rid);
for (const [k, n] of Object.entries(info.needs)) for (let i = 0; i < n; i++) await call("/src/lib/story.ts", "devStoryGive", { item: `ing:${k}` });
const cook = await call("/src/lib/hunt.ts", "cookBait", { food: info.food });
check("and it cooks like any bait", cook.ok?.cooking?.food === info.food, cook.err ?? cook.ok?.cooking);
const unknown = await call("/src/lib/hunt.ts", "cookBait", { food: "Organic Cryptid Kale Chips" });
check("a recipe you don't know won't cook", /don't know that recipe|still cooking/.test(unknown.err ?? ""), unknown);

// Which work: callers at a spot, by recipe.
const calls = await page.evaluate(async () => {
  const hs = await import("/src/lib/hunt-supplies.ts"); const r = await import("/src/lib/hunt-recipes.ts"); const c = await import("/src/lib/cryptids.ts");
  const spot = ["osm:n1", "woods", "Woods", 44.5, -88.0];
  const at = Date.now();
  const out = {};
  for (const x of r.SECRET_RECIPES) { const list = hs.baitCallers(x.food, spot, "WI", at, () => false); out[x.effect] = Math.max(out[x.effect] ?? 0, list.length); out[x.effect + "-tiers"] = [...new Set(list.map((k) => k.tier))]; }
  out.normal = hs.baitCallers("Pie", spot, "WI", at, () => false).length;
  return out;
});
check("duds call nothing", calls.dud === 0, calls);
check("the good ones call whatever's around (more than an ordinary bait)", calls.any > calls.normal, calls);
check("the rare ones only call regional creatures", calls.rare > 0 && calls["rare-tiers"].every((t) => t === "regional"), calls);

// The screen: the pets section and a pet's post.
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(600);
await page.getByRole("tab", { name: "Town" }).click(); await page.waitForTimeout(400);
await page.getByRole("tab", { name: /Squatchslist/ }).click(); await page.waitForTimeout(1500);
await page.screenshot({ path: "tests/browser/.run/sc/squatch-shops-home.png" });
await page.getByRole("button", { name: /^pets/ }).click(); await page.waitForTimeout(1200);
const firstPet = page.getByRole("list", { name: "pets listings" }).getByRole("button").first();
if (await firstPet.count()) { await firstPet.click(); await page.waitForTimeout(600); }
await page.screenshot({ path: "tests/browser/.run/sc/squatch-pet.png" });
await page.getByRole("tab", { name: "Station" }).click(); await page.waitForTimeout(1500);
await page.screenshot({ path: "tests/browser/.run/sc/squatch-station.png", fullPage: false });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
