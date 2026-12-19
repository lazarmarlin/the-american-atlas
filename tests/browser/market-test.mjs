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
const A = await person("ann"), Bo = await person("bob"), C = await person("cal");
const code = (await A.call("/src/lib/friends.ts", "myFriendCode")).ok.code;
await Bo.call("/src/lib/friends.ts", "acceptFriend", { code });
// Ann: two clear photos; sells one to the paper for cash
const ids = await A.page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const { filePhoto } = await import("/src/lib/bounty.ts");
  const c = document.createElement("canvas"); c.width = 600; c.height = 800; const g = c.getContext("2d"); g.fillStyle = "#357"; g.fillRect(0, 0, 600, 800);
  const out = [];
  for (const kind of ["mothman", "bigfoot"]) {
    const sp = await catchCryptid({ data: { lab: true, kind, lat, lon, county: "Oneida" } });
    await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg"), clear: true, odds: 20, at: Date.now() });
    await filePhoto({ data: { id: sp.id, clear: true } });
    out.push({ id: sp.id, url: c.toDataURL("image/jpeg") });
  }
  return out;
}, [HOME.lat, HOME.lon]);
// Bob needs cash: sell his own photo
await Bo.page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { filePhoto, sellPhoto } = await import("/src/lib/bounty.ts");
  const sp = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat, lon, county: "Oneida" } });
  await filePhoto({ data: { id: sp.id, clear: true } });
  await sellPhoto({ data: { id: sp.id, clear: true, state: "WI", to: "paper", paper: "x" } });
}, [HOME.lat, HOME.lon]);
const thumb = ids[1].url.slice(0, 50000);
let r = await A.call(B, "listPhoto", { id: ids[1].id, clear: true, price: 30, image: ids[1].url, thumb: ids[1].url });
check("Ann lists a photo", r.ok?.id, r);
let e = await A.call(B, "photoOffers", { id: ids[1].id, clear: true, state: "WI" });
check("listed: can't sell it to the Bureau", /friends market/.test(e.ok?.notForSale ?? ""), e);
const aw0 = (await A.call(B, "myWallet")).ok;
r = await A.call(B, "listFilm", { rolls: 1, price: 6 });
check("Ann lists a roll of film (held)", r.ok?.film === aw0.film - 12, r);
let bb = (await Bo.call(B, "marketBoard")).ok;
check("Bob sees both", bb.friends.length === 2 && bb.friends.some((l) => l.photo?.kind === "bigfoot") && bb.friends.some((l) => l.rolls === 1), bb);
let cc = (await C.call(B, "marketBoard")).ok;
check("not friends: Cal sees nothing", cc.friends.length === 0, cc);
const photoL = bb.friends.find((l) => l.photo), filmL = bb.friends.find((l) => l.rolls);
e = await C.call(B, "buyListing", { id: photoL.id });
check("Cal can't buy (not a friend)", /gone|short/.test(e.err ?? ""), e);
const bw0 = (await Bo.call(B, "myWallet")).ok;
r = (await Bo.call(B, "buyListing", { id: photoL.id })).ok;
check("Bob buys the photo: picture comes with it", r?.photo?.image?.startsWith("data:image/jpeg") && r.wallet.cash === bw0.cash - 30, r && { cash: r.wallet.cash, img: r.photo?.image?.slice(0, 30) });
const aw1 = (await A.call(B, "myWallet")).ok;
check("Ann gets $30 less 5% ($28)", aw1.cash === aw0.cash + 28, [aw0.cash, aw1.cash]);
e = await Bo.call(B, "buyListing", { id: photoL.id });
check("can't buy twice", /gone/.test(e.err ?? ""), e);
r = (await Bo.call(B, "buyListing", { id: filmL.id })).ok;
check("Bob buys the film", r?.wallet.film === bw0.film + 12, r?.wallet);
let col = (await Bo.call(B, "myCollection")).ok;
check("in Bob's collection", col.length === 1 && col[0].specimenId === ids[1].id, col);
e = await A.call(B, "photoOffers", { id: ids[1].id, clear: true, state: "WI" });
check("Ann can't sell it anymore", /isn't yours/.test(e.err ?? ""), e);
r = (await Bo.call(B, "photoOffers", { id: ids[1].id, clear: true, state: "WI" })).ok;
check("Bob can sell it on", r?.bureau?.amount > 0, r);
r = (await Bo.call(B, "sendForGrading", { id: ids[1].id, clear: true, express: true }));
check("Bob can grade it", r.ok?.readyAt, r);
// Cancel returns film
await A.call(B, "listFilm", { rolls: 1, price: 9 });
const mine = (await A.call(B, "marketBoard")).ok.mine.find((l) => l.rolls);
const before = (await A.call(B, "myWallet")).ok.film;
const after = (await A.call(B, "cancelListing", { id: mine.id })).ok.film;
check("take down film: back in the bag", after === before + 12, [before, after]);
// Change a price without taking it down; take a photo down and hear where it went; list it again; sold first, said so.
{
  const D = "/src/lib/squatch-desk.ts";
  const listed = (await A.call(B, "listPhoto", { id: ids[0].id, clear: true, price: 40, image: ids[0].url, thumb: ids[0].url })).ok;
  check("Ann lists her mothman photo at $40", listed?.id, listed);
  let board = (await A.call(D, "sqReprice", { id: listed.id, price: 25 })).ok;
  check("Squatchslist: change the price to $25, still up", board?.note === "Now $25." && board.mine.find((p) => p.id === listed.id)?.price === 2500 && board.mine.find((p) => p.id === listed.id)?.status === "open", board?.note);
  const rp = await A.call(B, "repriceListing", { id: listed.id, price: 22 });
  check("the photo's List panel: change it to $22", rp.ok?.price === 22 && (await A.call(B, "marketBoard")).ok.mine.find((l) => l.id === listed.id)?.price === 22, rp);
  check("someone else can't change it", /isn't yours/.test((await Bo.call(B, "repriceListing", { id: listed.id, price: 1 })).err ?? ""));
  board = (await A.call(D, "sqTakeDown", { id: listed.id })).ok;
  check("take it down: says where the photo went (back with her catch)", /Taken down\. The photo's yours again, with your catch/.test(board?.note ?? ""), board?.note);
  const again = (await A.call(B, "listPhoto", { id: ids[0].id, clear: true, price: 1, image: ids[0].url, thumb: ids[0].url })).ok;
  check("…and it lists again straight away, at a new price", again?.id && again.id !== listed.id, again);
  const stir = (await A.call(D, "devMarketStir", { id: again.id, hours: 3, sure: "buy" })).ok;
  check("a townsperson buys it at $1", stir?.sold, stir);
  const late = await A.call(B, "cancelListing", { id: again.id });
  check("taking it down after it sold: says it sold, and to whom", /already sold, to [A-Z]/.test(late.err ?? ""), late);
  board = (await A.call(D, "sqTakeDown", { id: again.id })).ok;
  check("…on Squatchslist too", /already sold/.test(board?.note ?? ""), board?.note);
  check("…and a price change too", /already sold/.test((await A.call(B, "repriceListing", { id: again.id, price: 5 })).err ?? ""));
}
// UI: Ann's sold photo marked; Bob's collection
await A.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await A.page.getByRole("button", { name: "Cryptid Hunt" }).click(); await A.page.waitForTimeout(4000);
await A.page.getByRole("button", { name: "Basecamp" }).click(); await A.page.waitForTimeout(800);
await A.page.getByRole("tab", { name: "Money" }).click(); await A.page.waitForTimeout(2500);
const soldMark = await A.page.evaluate(async (id) => (await (await import("/src/lib/hunt-photos.ts")).getHuntPhoto(id))?.sold?.to, ids[1].id);
check("Ann's phone: photo marked sold to Bob", /bob/i.test(soldMark ?? ""), soldMark);
await Bo.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await Bo.page.getByRole("button", { name: "Cryptid Hunt" }).click(); await Bo.page.waitForTimeout(4000);
await Bo.page.getByRole("button", { name: "Basecamp" }).click(); await Bo.page.waitForTimeout(800);
await Bo.page.getByRole("tab", { name: "Money" }).click(); await Bo.page.waitForTimeout(2500);
await Bo.page.evaluate(async ([v, s]) => (await import("/src/components/hunt-money.tsx")).openMoney(v, s ?? undefined), ["friends", null]); await Bo.page.waitForTimeout(1500);
const bt = await Bo.page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Basecamp"]')?.innerText ?? "");
check("Bob's Money tab: his collection (the market is on Squatchslist)", /Squatchslist now/i.test(bt) && /Your collection/i.test(bt), bt.slice(0, 600));
await Bo.page.evaluate(() => [...document.querySelectorAll('[role="dialog"][aria-label="Basecamp"] p')].find((p) => /Friends market/i.test(p.textContent))?.scrollIntoView());
await Bo.page.screenshot({ path: "tests/browser/.run/sc/market.png" });
await Bo.page.getByRole("button", { name: "Bigfoot photo" }).click(); await Bo.page.waitForTimeout(1500);
await Bo.page.screenshot({ path: "tests/browser/.run/sc/collection.png" });
const vt = await Bo.page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Bigfoot photo (bought)"]')?.innerText ?? "");
check("collection viewer", /Bought from/.test(vt) && /Grade/.test(vt), vt);
check("no page errors", !A.errs.length && !Bo.errs.length, [...A.errs, ...Bo.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
