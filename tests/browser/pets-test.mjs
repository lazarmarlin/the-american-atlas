import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag, oldServer = false) {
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
const P = "/src/lib/pets.ts", B = "/src/lib/bounty.ts";
const A = await person("ann"), Bo = await person("bob");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await Bo.call("/src/lib/friends.ts", "acceptFriend", { code });
// Old server wallet: Money tab must not crash
await A.page.evaluate(async () => { const { useWallet } = await import("/src/lib/hunt-wallet.ts"); useWallet.getState().set({ cash: 5, film: 36, filmBuy: 9, filmSell: 7, filmChart: [9, 9], paperAt: 0, coupon: false, kit: [], gear: {}, gearCap: 9, prices: {} }); });
const okOld = await A.page.evaluate(async () => { const { useWallet } = await import("/src/lib/hunt-wallet.ts"); const w = useWallet.getState().wallet; return w.station === "tent" && w.stations.length === 1 && w.cred === 50; });
check("old server's wallet gets defaults (no 'bg' crash)", okOld);
// Cash
await A.page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); for (const k of ["bigfoot", "mothman", "jersey-devil", "bigfoot"]) { const sp = await catchCryptid({ data: { lab: true, kind: k, lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: "bureau" } }).catch(() => {}); } });
let den = (await A.call(P, "adoptPet", { species: "ferret", name: "Biscuit" })).ok;
check("adopt a ferret: comes along, fed", den?.pets.length === 1 && den.pets[0].active && den.pets[0].name === "Biscuit" && den.pets[0].fedAt > 0, den);
const pid = den.pets[0].id;
let e = await A.call(P, "feedPet", { id: pid });
check("not hungry yet", /not hungry/.test(e.err ?? ""), e);
e = await A.call(P, "customizePet", { id: pid, name: "Sir Biscuit", coat: "gold", accessory: "tophat" });
check("can't wear what you haven't bought", /from the market/.test(e.err ?? ""), e);
await A.call(B, "buyItem", { item: "petcoat:gold" });
const wst = (await A.call(B, "buyItem", { item: "petacc:tophat" })).ok;
check("bought a coat and a hat on the market", wst?.styles["petcoat:gold"] === 1 && wst.styles["petacc:tophat"] === 1, wst?.styles);
den = (await A.call(P, "customizePet", { id: pid, name: "Sir Biscuit", coat: "gold", accessory: "tophat" })).ok;
check("customized", den.pets[0].name === "Sir Biscuit" && den.pets[0].coat === "gold" && den.pets[0].accessory === "tophat", den.pets[0]);
den = (await A.call(P, "buyDecor", { id: "woodstove" })).ok;
check("woodstove: placed, comfort 3", den.room.floor.includes("woodstove") && den.comfort === 3, den);
den = (await A.call(P, "buyDecor", { id: "rug" })).ok;
den = (await A.call(P, "placeDecor", { slot: "floor", index: 0, id: "rug" })).ok;
check("move things around", den.room.floor[0] === "rug", den.room);
e = await A.call(P, "placeDecor", { slot: "wall", index: 0, id: "rug" });
check("a rug doesn't go on the wall", /doesn't go/.test(e.err ?? ""), e);
// Ferret boost on photo prices
const ids = await A.page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); const sp = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); return sp.id; });
const o = (await A.call(B, "photoOffers", { id: ids, clear: true, state: "PA" })).ok;
check("ferret charms buyers", o.bureau.parts.some((p) => /ferret/.test(p)), o.bureau.parts);
e = await A.call(B, "sellItem", { item: "petacc:tophat" });
check("can't sell the hat off its head", /wearing/.test(e.err ?? ""), e);
// Pet XP from a catch (lab catches count)
const xp0 = den.pets.find((p) => p.id === pid).xp;
await A.page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); await catchCryptid({ data: { lab: true, kind: "mothman", lat: 40, lon: -80, county: "" } }); });
den = (await A.call(P, "myDen")).ok;
check("the pet along earns XP", den.pets.find((p) => p.id === pid).xp > xp0, [xp0, den.pets.find((p) => p.id === pid).xp]);
// Breeds and new pets
await A.call("/src/lib/bounty.ts", "devCash", { cash: 2000 });
den = (await A.call(P, "adoptPet", { species: "hound", breed: "corgi", name: "Waffles" })).ok;
const corgi = den?.pets.find((p) => p.name === "Waffles");
check("adopt a corgi (dog breed)", corgi?.species === "hound" && corgi.breed === "corgi", den?.pets);
await A.page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); for (const k of ["bigfoot", "mothman", "jersey-devil", "bigfoot"]) { const sp = await catchCryptid({ data: { lab: true, kind: k, lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: "bureau" } }).catch(() => {}); } });
const bc = await A.call(P, "adoptPet", { species: "cat", breed: "black-cat" }); if (bc.err) console.log("black cat:", bc.err); den = bc.ok;
check("adopt a black cat (default name)", den?.pets.some((p) => p.breed === "black-cat" && p.name === "Black cat"), den?.pets.map((p) => p.name));
den = (await A.call(P, "adoptPet", { species: "jackalope" })).ok ?? den;
const jack = den.pets.find((p) => p.species === "jackalope");
if (jack) {
  const before = (await A.call(B, "myWallet")).ok;
  await A.call(P, "bringPet", { id: jack.id });
  const after = (await A.call(B, "myWallet")).ok;
  check("jackalope along: cheaper film and outfitters", after.filmBuy <= before.filmBuy && after.prices["kit:tripod"] < before.prices["kit:tripod"], [before.filmBuy, after.filmBuy, before.prices["kit:tripod"], after.prices["kit:tripod"]]);
  await A.call(P, "bringPet", { id: pid });
} else console.log("    (jackalope: not enough cash)");
// Sell a pet to a friend
const corgiId = den.pets.find((p) => p.breed === "corgi")?.id;
if (corgiId) {
  const lr = await A.call(B, "listPet", { id: corgiId, price: 20 });
  check("list the corgi", lr.ok?.id, lr);
  const bboard = (await Bo.call(B, "marketBoard")).ok;
  const pl = bboard.friends.find((l) => l.what === "pet");
  check("Bob sees the corgi for sale (level shown)", pl?.pet?.name === "Waffles" && pl.pet.level >= 1, bboard.friends);
  await Bo.page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); const sp = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: "paper", paper: "x" } }); });
  const got = await Bo.call(B, "buyListing", { id: pl.id });
  check("Bob buys the corgi", !got.err, got.err);
  const bden = (await Bo.call(P, "myDen")).ok;
  check("the corgi is Bob's now, coming along", bden.pets.some((p) => p.name === "Waffles" && p.active && !p.listed), bden.pets);
  const aden = (await A.call(P, "myDen")).ok;
  check("and gone from Ann's station", !aden.pets.some((p) => p.id === corgiId), aden.pets.length);
}
// Pet shop prices (daily) and the Delivery System
const shop = await A.page.evaluate(async () => { const s = await import("/src/lib/station.ts"); const m = await import("/src/lib/photo-market.ts"); const d = m.marketDay(); return [s.petShopPrice("cat", "siamese", d), s.petShopPrice("cat", "siamese", d), s.petShopPrice("cat", "siamese", d + 1), s.deliverySystem("hound", "corgi"), s.deliverySystem("raccoon", null)]; });
check("pet shop prices: same all day, change by day; Delivery System names", shop[0] === shop[1] && shop[0] > 0 && shop[3] === "The Corgi Delivery System" && shop[4] === "The Raccoon Delivery System", shop);
const Cy = await person("cy");
const d1 = await Cy.call(P, "petDelivery"); const d2 = await Cy.call(P, "petDelivery");
check("delivery: rolled once a day (second roll is always nothing)", !d1.err && d2.ok === null, [d1, d2]);
const dd = (await Cy.call(P, "devDelivery")).ok;
check("forced delivery: a pet with a name and a story", dd?.pet?.id && /Delivery System$/.test(dd.system) && dd.how.length > 10, dd);
const cden = (await Cy.call(P, "myDen")).ok;
check("delivered pet is home, coming along", cden.pets.length === 1 && cden.pets[0].active, cden.pets);
// Strays: find a place id with a stray right now and put a diner there.
const HOME = { lat: 40.4406, lon: -79.9959 };
const st = await Cy.page.evaluate(async ([lat, lon]) => { const s = await import("/src/lib/station.ts"); const c = await import("/src/lib/cryptids.ts"); const w = c.windowOf(Date.now()); let n = 700000; while (!s.strayAt(`osm:n${n}`, w)) n++; let m = 800000; while (s.strayAt(`osm:n${m}`, w) || s.strayAt(`osm:n${m}`, w - 1)) m++; return { tile: c.huntTile(lat, lon), id: `osm:n${n}`, none: `osm:n${m}`, stray: s.strayAt(`osm:n${n}`, w) }; }, [HOME.lat, HOME.lon]);
await Cy.call("/src/lib/hunt.ts", "devHuntSpots", { tile: st.tile, spots: [], supplies: [[st.id, "meat", "Joe's Diner", HOME.lat, HOME.lon], [st.none, "meat", "Empty Deli", HOME.lat + 0.0003, HOME.lon]] });
let r = await Cy.call(P, "befriendStray", { place: st.none, tile: st.tile, lat: HOME.lat + 0.0003, lon: HOME.lon, accuracy: 5 });
check("no stray there: it wandered off", /wandered/.test(r.err ?? ""), r);
r = await Cy.call(P, "befriendStray", { place: st.id, tile: st.tile, lat: HOME.lat + 0.01, lon: HOME.lon, accuracy: 5 });
check("too far: get closer", /closer/.test(r.err ?? ""), r);
await Cy.page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); const sp = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: "bureau" } }).catch(() => {}); });
r = await Cy.call(P, "befriendStray", { place: st.id, tile: st.tile, lat: HOME.lat, lon: HOME.lon, accuracy: 5 });
check("treat the stray: it follows you home", r.ok?.pet?.species === st.stray.species && r.ok.pets.length === 2, [r, st.stray]);
r = await Cy.call(P, "befriendStray", { place: st.id, tile: st.tile, lat: HOME.lat, lon: HOME.lon, accuracy: 5 });
check("same stray twice: no", /already/.test(r.err ?? ""), r);
// Stray card in the hunt UI (fake GPS at the diner) — uses a fresh place so it's still there
const st2 = await Cy.page.evaluate(async ([taken]) => { const s = await import("/src/lib/station.ts"); const c = await import("/src/lib/cryptids.ts"); const w = c.windowOf(Date.now()); let n = 900000; while (!s.strayAt(`osm:n${n}`, w)) n++; return `osm:n${n}`; }, [st.id]);
await Cy.call("/src/lib/hunt.ts", "devHuntSpots", { tile: st.tile, spots: [], supplies: [[st2, "meat", "Joe's Diner", HOME.lat, HOME.lon]] });
await Cy.page.context().grantPermissions(["geolocation"]); await Cy.page.context().setGeolocation({ latitude: HOME.lat, longitude: HOME.lon, accuracy: 5 });
await Cy.page.goto("http://127.0.0.1:8080/"); await Cy.page.waitForTimeout(4000);
await Cy.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await Cy.page.getByRole("button", { name: "Cryptid Hunt" }).click(); await Cy.page.waitForTimeout(6000);
await Cy.page.screenshot({ path: "tests/browser/.run/sc/stray-card.png" });
const strayTxt = await Cy.page.evaluate(() => document.body.innerText);
check("stray card shows by the diner", /A stray/.test(strayTxt) && /Joe's Diner/.test(strayTxt) && /Treat \$2/.test(strayTxt), strayTxt.slice(-600));
check("no page errors (Cy)", !Cy.errs.length, Cy.errs);
// Friend visit
const annId = (await Bo.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const fd = (await Bo.call(P, "friendDen", { friendId: annId })).ok;
check("Bob sees Ann's room and pet", fd.pet?.name === "Sir Biscuit" && fd.comfort >= 1, fd);
// UI: Station tab
await A.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await A.page.getByRole("button", { name: "Cryptid Hunt" }).click(); await A.page.waitForTimeout(4000);
await A.page.getByRole("button", { name: "Basecamp" }).click(); await A.page.waitForTimeout(800);
await A.page.getByRole("tab", { name: "Money" }).click(); await A.page.waitForTimeout(1200);
check("money tab opens (no crash)", !A.errs.length, A.errs);
await A.page.getByRole("tab", { name: "Station" }).click(); await A.page.waitForTimeout(2500);
await A.page.screenshot({ path: "tests/browser/.run/sc/station-tab.png" });
const t = await (async () => { let all = ""; for (const [v, s] of [["home"], ["pets"], ["shop", "furniture"], ["shop", "sets"], ["shop", "pets"], ["shop", "luxury"], ["shop", "chests"], ["research"], ["trophies"]]) { await A.page.evaluate(async ([v, s]) => (await import("/src/components/screen-tabs.tsx")).goToScreen("station", v, s), [v, s ?? null]); await A.page.waitForTimeout(900); all += "\n" + (await A.page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "")); } return all; })();
await A.page.evaluate(async ([v, s]) => (await import("/src/components/screen-tabs.tsx")).goToScreen("station", v, s ?? undefined), ["pets", null]); await A.page.waitForTimeout(1500);
check("station tab: pet, room, shop", /Sir Biscuit/.test(t) && /The room/i.test(t) && /Furniture and decorations/i.test(t) && /Pet shop|stray|Delivery/i.test(t), t.slice(0, 500));
await A.page.getByText("Sir Biscuit").first().scrollIntoViewIfNeeded();
await A.page.screenshot({ path: "tests/browser/.run/sc/pet-card.png" });
await A.page.getByRole("button", { name: "See in AR" }).first().click(); await A.page.waitForTimeout(2500);
await A.page.screenshot({ path: "tests/browser/.run/sc/pet-ar.png" });
check("pet AR opens (camera or field)", await A.page.getByRole("dialog", { name: /in AR/ }).count() === 1);
await A.page.getByRole("button", { name: "Close" }).last().click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: "Customize" }).first().click(); await A.page.waitForTimeout(800);
await A.page.screenshot({ path: "tests/browser/.run/sc/pet-edit.png" });
check("customize sheet", await A.page.getByRole("dialog", { name: /Customize/ }).count() === 1);
check("no page errors", !A.errs.length && !Bo.errs.length, [...A.errs, ...Bo.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
