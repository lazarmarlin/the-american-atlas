// The market on Squatchslist: photos, film and pets listed by players, bought by anyone (no friendship),
// townsfolk offers and buys, the Money › Collection screen, visited (purple) links, and the clear-photo streak.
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
const B = "/src/lib/bounty.ts", S = "/src/lib/squatch-desk.ts";
const A = await person("ann"), C = await person("cal");
await A.call(B, "devCash", { cash: 50, film: 12 * 12 });
await C.call(B, "devCash", { cash: 100 });
// Ann: a clear photo of her catch.
const shot = await A.page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const { filePhoto } = await import("/src/lib/bounty.ts");
  const c = document.createElement("canvas"); c.width = 600; c.height = 800; const g = c.getContext("2d"); g.fillStyle = "#357"; g.fillRect(0, 0, 600, 800);
  const sp = await catchCryptid({ data: { lab: true, kind: "mothman", lat, lon, county: "Oneida" } });
  const url = c.toDataURL("image/jpeg");
  await saveHuntPhoto(sp.id, { url, clear: true, odds: 20, at: Date.now() });
  await filePhoto({ data: { id: sp.id, clear: true } });
  return { id: sp.id, url };
}, [HOME.lat, HOME.lon]);
let r = await A.call(B, "listPhoto", { id: shot.id, clear: true, price: 5, image: shot.url, thumb: shot.url.slice(0, 50000) });
check("Ann lists a photo", r.ok?.id, r);
const photoId = r.ok?.id;
// Cal, not her friend, sees it under photos.
r = await C.call(S, "sqBoard", { section: "photos" });
const post = r.ok?.posts?.find((p) => p.id === photoId);
check("it's on Squatchslist under photos (anyone sees it)", post && post.section === "photos" && /Mothman photo, clear/i.test(post.title) && post.market?.thumb, post ?? r);
check("not in for sale", !(await C.call(S, "sqBoard", { section: "sale" })).ok.posts.some((p) => p.id === photoId));
// Ann's own: in my posts.
r = await A.call(S, "sqBoard", { section: null });
check("Ann sees it in her posts", r.ok.mine.some((p) => p.id === photoId && p.mine));

// Film from the posting form (the screen), and Cal buys the photo on the screen.
const open = async (P) => {
  await P.goto(BASE + "/"); await P.waitForTimeout(3000);
  await P.getByRole("button", { name: "Skip" }).click().catch(() => {});
  await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await P.getByRole("button", { name: "Cryptid Hunt" }).click(); await P.waitForTimeout(2500);
  // A pet that turned up (the Delivery System): say thanks.
  const gift = P.getByRole("dialog", { name: /Delivery System/ });
  if (await gift.count()) await gift.getByRole("button").last().click();
  await P.getByRole("button", { name: "Basecamp" }).click(); await P.waitForTimeout(600);
  await P.getByRole("tab", { name: "Town" }).click(); await P.waitForTimeout(400);
  await P.getByRole("tab", { name: /Squatchslist/ }).click(); await P.waitForTimeout(1500);
};
await open(C.page);
const cashBefore = (await C.call(B, "myWallet"))?.ok?.cash;
await C.page.getByRole("button", { name: /^photos/ }).click(); await C.page.waitForTimeout(1500);
await C.page.screenshot({ path: "tests/browser/.run/sc/sqm-photos.png" });
check("photos section says where to list from", /List a photo from its viewer/.test(await C.page.getByLabel("Squatchslist", { exact: true }).innerText()));
const row = C.page.getByRole("list", { name: "photos listings" }).getByRole("button", { name: /Mothman photo/ }).first();
check("the listing shows, blue", (await row.count()) === 1 && !(await row.locator("[data-visited]").count()));
await row.click(); await C.page.waitForTimeout(600);
await C.page.screenshot({ path: "tests/browser/.run/sc/sqm-post.png" });
check("the post shows the picture, no report or post office", (await C.page.getByAltText("The photo (a preview)").count()) === 1 && !(await C.page.getByRole("button", { name: "report" }).count()) && /straight to your collection/.test(await C.page.getByLabel("Squatchslist", { exact: true }).innerText()));
await C.page.getByRole("button", { name: /buy it/ }).click(); await C.page.waitForTimeout(2500);
const note = await C.page.getByRole("alert").first().innerText().catch(() => "");
check("bought: in your collection", /collection/.test(note), note);
const hp = await C.page.evaluate(async (id) => (await import("/src/lib/hunt-photos.ts")).getHuntPhoto(id), shot.id);
check("the picture's on Cal's phone, bought from Ann", hp?.url && hp.bought?.price === 5, hp);
r = await A.call(B, "marketBoard");
check("Ann's shows sold", r.ok.sold.some((l) => l.id === photoId));
// Visited: purple after a revisit of the list.
await C.page.getByRole("button", { name: "Squatchslist home" }).click(); await C.page.waitForTimeout(500);
const visited = await C.page.evaluate(() => JSON.parse(localStorage.getItem("atlas.sq-visited") ?? "{}"));
check("opened listings are remembered (purple for a few days)", Boolean(visited[photoId]), visited);

// Film via the form.
await open(A.page);
await A.page.getByRole("button", { name: "create a posting" }).click(); await A.page.waitForTimeout(400);
const form = A.page.getByRole("form", { name: "New posting" });
check("photos isn't a section you can post in by hand", !(await form.locator("select").first().locator("option", { hasText: /^photos$/ }).count()));
await form.getByPlaceholder(/Night vision/).fill("Film, fresh");
await form.locator("select").nth(1).selectOption("film");
await form.locator('input[type="number"]').nth(1).fill("9");
await form.getByRole("button", { name: "publish" }).click(); await A.page.waitForTimeout(2500);
r = await A.call(S, "sqBoard", { section: "sale" });
const film = r.ok.posts.find((p) => p.market?.what === "film" && p.mine);
check("film goes up under for sale", film && /1 roll of film/.test(film.title) && film.price === 900, r.ok.posts.map((p) => p.title));

// Townsfolk: offers on a pricey listing, buys on a cheap one (several, since it's luck by the day).
const offerIds = [], buyIds = [];
for (let i = 0; i < 6; i++) {
  r = await A.call(B, "listFilm", { rolls: 0 + 1, price: 500 });
  if (r.err) break;
}
const mine = (await A.call(S, "sqBoard", { section: null })).ok.mine.filter((p) => p.market?.what === "film" && p.status === "open");
for (const p of mine) (p.price >= 50000 ? offerIds : buyIds).push(p.id);
let offered = null, bought = null;
for (const id of offerIds) { const s = (await A.call(S, "devMarketStir", { id, hours: 3, sure: "offer" })).ok; if (s?.offers?.length && !offered) offered = { id, offer: s.offers[0] }; if (s?.sold) check("an overpriced listing isn't bought", false, s); }
check("townsfolk make offers under the asking price", offered && offered.offer.price < 500, { offerIds, offered });
// Cheap ones: list Ann's last rolls at $1 and let the town look.
for (let i = 0; i < 3; i++) await A.call(B, "listFilm", { rolls: 1, price: 1 });
const cheap = (await A.call(S, "sqBoard", { section: null })).ok.mine.filter((p) => p.market?.what === "film" && p.status === "open" && p.price === 100);
// One with the dice made to land (luck aside), and one too new to be bought yet.
let s1 = (await A.call(S, "devMarketStir", { id: cheap[0].id, hours: 1.5, sure: "buy" })).ok;
check("not bought in its first couple of hours", !s1?.sold, s1);
s1 = (await A.call(S, "devMarketStir", { id: cheap[0].id, hours: 3, sure: "buy" })).ok;
if (s1?.sold) bought = s1;
check("a cheap listing gets bought by someone in town (luck by the day)", bought?.buyer, { cheap: cheap.length, bought });
if (offered) {
  const cash0 = (await A.call(B, "myWallet")).ok.cash;
  r = await A.call(S, "sqOffer", { id: offered.offer.id, take: true });
  const cash1 = (await A.call(B, "myWallet")).ok.cash;
  check("taking an offer sells it (less 5%)", /Sold for/.test(r.ok?.note ?? "") && cash1 - cash0 === offered.offer.price - Math.ceil(offered.offer.price * 0.05), { note: r.ok?.note ?? r.err, cash0, cash1 });
  const sold = r.ok.mine.find((p) => p.id === offered.id);
  check("shows who bought it", sold?.status === "sold" && sold.market?.soldTo, sold);
}
// The offers on the screen.
const another = offerIds.find((id) => id !== offered?.id);
if (another) {
  const s = (await A.call(S, "devMarketStir", { id: another, hours: 30, sure: "offer" })).ok;
  if (s.offers.length) {
    await open(A.page);
    await A.page.getByRole("button", { name: "my posts" }).click(); await A.page.waitForTimeout(1500);
    await A.page.getByRole("list", { name: "my posts listings" }).getByRole("button").filter({ hasText: /offer/ }).first().click(); await A.page.waitForTimeout(600);
    await A.page.screenshot({ path: "tests/browser/.run/sc/sqm-offers.png" });
    check("offers show on your post, with take it / no thanks", (await A.page.getByLabel("Offers").getByRole("button", { name: "no thanks" }).count()) >= 1);
    await A.page.getByLabel("Offers").getByRole("button", { name: "no thanks" }).first().click(); await A.page.waitForTimeout(1500);
    check("turning one down", /Turned down/.test(await A.page.getByLabel("Squatchslist", { exact: true }).innerText()));
  }
}
// Change a price on the screen: your post, a new price, still up.
{
  await open(A.page);
  await A.page.getByRole("button", { name: "my posts" }).click(); await A.page.waitForTimeout(1500);
  const minePosts = A.page.getByRole("list", { name: "my posts listings" }).getByRole("button");
  const n = await minePosts.count();
  let opened = false;
  for (let i = 0; i < n && !opened; i++) {
    if (/sold|closed/.test(await minePosts.nth(i).innerText())) continue;
    await minePosts.nth(i).click(); await A.page.waitForTimeout(600);
    opened = (await A.page.getByLabel("New price").count()) === 1;
    if (!opened) { await A.page.goBack().catch(() => {}); await A.page.waitForTimeout(400); }
  }
  check("your open post on Squatchslist has a change-price box", opened);
  if (opened) {
    await A.page.getByLabel("New price").fill("17");
    await A.page.getByRole("button", { name: "change price" }).click(); await A.page.waitForTimeout(1500);
    const sq = await A.page.getByLabel("Squatchslist", { exact: true }).innerText();
    check("…change it: \"Now $17.\", and it shows at $17 in your posts", /Now \$17\./.test(sq) && /\$17/.test(sq), sq.slice(0, 500));
  }
}
// Money › Collection.
await C.page.getByRole("tab", { name: "Money" }).click().catch(() => {}); await C.page.waitForTimeout(600);
await C.page.getByRole("tab", { name: /Collection/ }).click().catch((e) => console.log(String(e).slice(0, 200))); await C.page.waitForTimeout(2500);
await C.page.screenshot({ path: "tests/browser/.run/sc/sqm-collection.png" });
const body = await C.page.evaluate(() => document.body.innerText);
check("Money › Collection: your bought photos, and where the market went", /Your collection/i.test(body) && /Squatchslist now/.test(body) && (await C.page.getByRole("button", { name: /Mothman photo/ }).count()) >= 1, body.slice(0, 300));

// The clear-photo streak: each clear one halves the next one's chance today.
const st = await A.page.evaluate(async () => {
  const m = await import("/src/lib/cryptid-photo.ts");
  const { creatureById } = await import("/src/lib/cryptids.ts");
  const c = creatureById.get("mothman");
  localStorage.removeItem("atlas.clears-today");
  const a = m.rollOdds(c, true, 1.7).odds;
  localStorage.setItem("atlas.clears-today", JSON.stringify({ day: new Date().toLocaleDateString("en-CA"), n: 2 }));
  const b = m.rollOdds(c, true, 1.7).odds;
  localStorage.setItem("atlas.clears-today", JSON.stringify({ day: "2000-01-01", n: 5 }));
  const d = m.rollOdds(c, true, 1.7).odds;
  return { a, b, d };
});
check("two clear photos today: the next is about 4× harder; a new day resets it", Math.abs(st.b / st.a - 4) < 1 && st.d === st.a, st);
check("no page errors", !A.errs.length && !C.errs.length, [...A.errs, ...C.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
