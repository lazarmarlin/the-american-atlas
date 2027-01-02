// Sightings card market (Bounty Bucks): selling to the counter, spares, today's stock and packs (with
// their limits), listing for other hunters and buying theirs, taking a listing down, townsfolk buying,
// not enough money; and packs from wins (first win against the computer, wins against friends), with
// the pack count on the Hunt's Cards button.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 40.0, longitude: -105.0 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}
const A = await person("ana"), B = await person("ben");
const M = "/src/lib/sightings/market.ts", C = "/src/lib/sightings/collection.ts";
const p = A.page;

// The Hunt's Cards button shows packs waiting.
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Map/ }).click().catch(() => {}); await p.waitForTimeout(1500);
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await p.getByRole("button", { name: "Cryptid Hunt" }).click(); await p.waitForTimeout(4000);
check("the Hunt's Cards button shows 3 packs to open", (await p.getByRole("button", { name: "Sightings cards (3 new)" }).count()) === 1);

// Money and cards to trade.
await A.call("/src/lib/bounty.ts", "devCash", { cash: 400 });
for (let i = 0; i < 3; i++) await A.call(C, "openPack");
let v = (await A.call(M, "cardMarket")).ok;
check("the market: $400, six cards at the counter, two packs today", v.cash === 400 && v.stock.length === 6 && v.pack.left === 2, { cash: v.cash, stock: v.stock.length, pack: v.pack });
check("…and the 15 cards from packs to sell", v.sellable.reduce((n, s) => n + s.count, 0) === 15, v.sellable);
check("starter and caught cards can't be sold", !(await A.call(M, "sellCards", { card: "black-dog", n: 3 })).ok || v.sellable.some((s) => s.id === "black-dog" && s.count >= 3));

// Sell one through the screen.
await p.getByRole("button", { name: /^Sightings cards/ }).click(); await p.getByTestId("sg-screen").waitFor({ timeout: 15000 }).catch(() => {});
await p.getByRole("tab", { name: "Market" }).click(); await p.getByTestId("sg-market").waitFor({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(800);
await p.screenshot({ path: "tests/browser/.run/sc/sg-market.png" });
const first = v.sellable[0];
await p.getByTestId("sg-sell-one").first().click(); await p.waitForTimeout(1500);
v = (await A.call(M, "cardMarket")).ok;
check(`selling a card pays today's price ($${first.price})`, v.cash === 400 + first.price, { cash: v.cash });
check("…and it leaves the collection", (v.sellable.find((s) => s.id === first.id)?.count ?? 0) === first.count - 1);
check("…with a note", /Sold a/.test(await p.getByTestId("sg-market-note").textContent()));

// Spares.
const spares = v.sellable.reduce((n, s) => n + s.spare, 0);
if (spares) {
  const worth = v.sellable.reduce((n, s) => n + s.spare * s.price, 0);
  const before = v.cash;
  const r = (await A.call(M, "sellSpares")).ok;
  check(`Sell all spares: ${spares} cards for $${worth}`, r && r.cash === before + worth && r.sellable.every((s) => s.spare === 0), r && { cash: r.cash });
  v = r;
} else console.log("(no spares this time)");

// The counter: one of each a day; packs: two a day.
const stockCard = v.stock[0];
const cashBefore = v.cash;
await p.getByRole("tab", { name: "Packs" }).click(); await p.waitForTimeout(400);
await p.getByRole("tab", { name: "Market" }).click(); await p.getByTestId("sg-market").waitFor(); await p.waitForTimeout(800);
await p.getByTestId("sg-buy-stock").first().click(); await p.waitForTimeout(1500);
v = (await A.call(M, "cardMarket")).ok;
check(`buying from the counter costs $${stockCard.price}`, v.cash === cashBefore - stockCard.price && v.stock[0].bought, { cash: v.cash });
check("…and the card is yours (and sellable)", v.sellable.some((s) => s.id === stockCard.id));
check("one of each a day", /One of each a day/.test((await A.call(M, "buyFromCounter", { card: stockCard.id })).err ?? ""));
check("only today's stock", /not at the counter today/.test((await A.call(M, "buyFromCounter", { card: ["mothman", "jersey-devil", "dogman"].find((c) => !v.stock.some((s) => s.id === c)) })).err ?? ""));
const packsBefore = (await A.call(C, "myCollection")).ok.packs.left;
const p1 = await A.call(M, "buyPack"); const p2 = await A.call(M, "buyPack"); const p3 = await A.call(M, "buyPack");
check("two packs a day at the counter", p1.ok && p2.ok && /2 packs a day/.test(p3.err ?? ""), { p3 });
check("…and they're waiting on the Packs tab", (await A.call(C, "myCollection")).ok.packs.left === packsBefore + 2);
check(`…for $${v.pack.price} each`, p2.ok.cash === v.cash - 2 * v.pack.price, { was: v.cash, now: p2.ok.cash });

// Listing for other hunters (through the screen), and Ben buying it.
v = p2.ok;
const toList = v.sellable[0];
await p.getByRole("tab", { name: "Packs" }).click(); await p.waitForTimeout(300);
await p.getByRole("tab", { name: "Market" }).click(); await p.getByTestId("sg-market").waitFor(); await p.waitForTimeout(800);
await p.getByTestId("sg-sellable").first().getByRole("button", { name: /^List / }).first().click(); await p.waitForTimeout(400);
await p.getByTestId("sg-list-price").fill("37");
await p.getByTestId("sg-list-go").click(); await p.waitForTimeout(1500);
v = (await A.call(M, "cardMarket")).ok;
const mine = v.mine[0];
check("a listed card shows under Your listings", mine && mine.price === 37 && !mine.soldTo && !mine.closed, v.mine);
check("…and it's out of the collection while it's up", (v.sellable.find((s) => s.id === mine.card)?.count ?? 0) === (toList.id === mine.card ? toList.count - 1 : v.sellable.find((s) => s.id === mine.card)?.count ?? 0));
const bv = (await B.call(M, "cardMarket")).ok;
check("Ben sees Ana's card for $37", bv.listings.some((l) => l.id === mine.id && l.price === 37 && /ana/i.test(l.seller)), bv.listings);
check("Ben can't afford it with no Bounty Bucks", /Not enough Bounty Bucks/.test((await B.call(M, "buyListing", { id: mine.id })).err ?? ""));
await B.call("/src/lib/bounty.ts", "devCash", { cash: 50 });
const anaCash = v.cash;
const bought = await B.call(M, "buyListing", { id: mine.id });
check("Ben buys it", bought.ok && bought.ok.cash === 50 - 37, bought);
{ const bc = await B.call(C, "myCollection"); check("…it's his now", bc.ok?.from.packs[mine.card] >= 1, { err: bc.err, card: mine.card, n: bc.ok?.from.packs[mine.card] }); }
v = (await A.call(M, "cardMarket")).ok;
check("Ana is paid the price less 5% ($35.15)", Math.abs(v.cash - (anaCash + 35.15)) < 0.01, { was: anaCash, now: v.cash });
check("…and sees who bought it", /ben/i.test(v.mine.find((l) => l.id === mine.id)?.soldTo ?? ""));
check("nobody buys it twice", /beat you/.test((await B.call(M, "buyListing", { id: mine.id })).err ?? ""));

// Taking one down gives the card back.
const again = v.sellable[0];
const up = (await A.call(M, "listCard", { card: again.id, price: 999 })).ok;
const listed = up.mine.find((l) => l.card === again.id && !l.soldTo && !l.closed);
const down = (await A.call(M, "unlistCard", { id: listed.id })).ok;
check("taking a listing down returns the card", (down.sellable.find((s) => s.id === again.id)?.count ?? 0) === again.count);
check("…and Ben can't buy it any more", /beat you/.test((await B.call(M, "buyListing", { id: listed.id })).err ?? ""));

// Townsfolk: a fairly priced card that's been up a while gets bought; an overpriced one doesn't.
const fair = (await A.call(M, "cardMarket")).ok.sellable[0];
const prices = await p.evaluate(async (id) => { const m = await import("/src/lib/sightings/market-prices.ts"); return { town: m.townValue(id) }; }, fair.id);
await A.call(M, "listCard", { card: fair.id, price: prices.town });
const pricey = (await A.call(M, "cardMarket")).ok.sellable.find((s) => s.count > 0);
await A.call(M, "listCard", { card: pricey.id, price: 1999 });
const cashT = (await A.call(M, "cardMarket")).ok.cash;
const t = (await A.call(M, "devTownBuys")).ok;
const sold = t.mine.find((l) => l.card === fair.id && l.price === prices.town);
check("townsfolk buy a fairly priced card", sold && sold.soldTo && !/ana|ben/i.test(sold.soldTo), t.mine);
check("…but not an overpriced one", t.mine.some((l) => l.price === 1999 && !l.soldTo));
check("…and Ana is paid for it", Math.abs(t.cash - (cashT + Math.round(prices.town * 95) / 100)) < 0.011, { was: cashT, now: t.cash });

// Unopened packs: sold to the counter, listed, bought by another hunter, taken down.
{
  let pv = (await B.call(M, "cardMarket")).ok;
  const have = pv.packs.have;
  check("the market counts Ben's unopened packs", have >= 2 && have === (await B.call(C, "myCollection")).ok.packs.left, { have });
  const sold = (await B.call(M, "sellPack")).ok;
  check(`selling an unopened pack pays $${pv.packs.sell}`, Math.abs(sold.cash - (pv.cash + pv.packs.sell)) < 0.01 && sold.packs.have === have - 1, { was: pv.cash, now: sold.cash });
  check("…cheaper than buying one (no loop)", pv.packs.sell < pv.pack.price && pv.packs.town < pv.pack.price);
  const listed = (await B.call(M, "listCard", { card: "pack", price: 25 })).ok;
  const packListing = listed.mine.find((l) => l.card === "pack" && !l.soldTo && !l.closed);
  check("a pack can be listed (it leaves Ben's packs)", packListing && listed.packs.have === have - 2, listed.mine);
  await A.call("/src/lib/bounty.ts", "devCash", { cash: 30 });
  const anaPacks = (await A.call(C, "myCollection")).ok.packs.left;
  const got = await A.call(M, "buyListing", { id: packListing.id });
  check("Ana buys the pack", got.ok && /Packs tab/.test(got.ok.note), got);
  check("…and has one more to open", (await A.call(C, "myCollection")).ok.packs.left === anaPacks + 1);
  const again = (await B.call(M, "listCard", { card: "pack", price: 999 })).ok;
  const back = (await B.call(M, "unlistCard", { id: again.mine.find((l) => l.card === "pack" && !l.soldTo && !l.closed).id })).ok;
  check("taking a pack listing down returns the pack", back.packs.have === have - 2);
  // The screen.
  await p.getByRole("tab", { name: "Packs" }).click(); await p.waitForTimeout(300);
  await p.getByRole("tab", { name: "Market" }).click(); await p.getByTestId("sg-market").waitFor(); await p.waitForTimeout(800);
  const anaView = (await A.call(M, "cardMarket")).ok;
  if (anaView.packs.have) {
    const cashNow = anaView.cash;
    await p.getByTestId("sg-sell-pack").click(); await p.waitForTimeout(1500);
    const after = (await A.call(M, "cardMarket")).ok;
    check("Sell a pack from the screen", after.packs.have === anaView.packs.have - 1 && after.cash > cashNow);
    await p.screenshot({ path: "tests/browser/.run/sc/sg-market-packs.png" });
  }
  while ((await B.call(M, "cardMarket")).ok.packs.have > 0) await B.call(M, "sellPack");
  check("with no packs left, selling one is refused", /No unopened packs/.test((await B.call(M, "sellPack")).err ?? ""));
}

// Print variants: a Shimmer copy counts as the card, sells for 3×, and can be listed.
{
  const S = "black-dog~shimmer";
  const before = (await A.call(C, "myCollection")).ok;
  await A.call(M, "devGiveCard", { card: S });
  const col = (await A.call(C, "myCollection")).ok;
  check("a Shimmer copy counts as one more of the card", col.owned["black-dog"] === (before.owned["black-dog"] ?? 0) + 1 && col.owned[S] === 1, { was: before.owned["black-dog"], now: col.owned["black-dog"], s: col.owned[S] });
  const v = (await A.call(M, "cardMarket")).ok;
  const row = v.sellable.find((x) => x.id === S);
  const plainRow = v.sellable.find((x) => x.id === "black-dog");
  check("…it's on the sell list, never as a spare, at 3× the card", row && row.spare === 0 && (!plainRow || Math.abs(row.price - 3 * plainRow.price) <= 2), { row, plainRow });
  const listed = (await A.call(M, "listCard", { card: S, price: 30 })).ok;
  check("…it can be listed, under its own name", /Shimmer Black Dog is up/.test(listed?.note ?? ""), listed?.note);
  const goals = (await A.call(C, "myCollection")).ok.goals;
  check("collection goals are counted", goals.length > 15 && goals.some((g) => g.id === "variant:shimmer"));
  await A.call(M, "unlistCard", { id: listed.mine.find((l) => l.card === S && !l.closed && !l.soldTo).id });
  const after = (await A.call(C, "myCollection")).ok;
  check("pulling your first Shimmer meets a goal: a pack", after.goals.find((g) => g.id === "variant:shimmer").done && after.packs.bonus.goals >= 1);
  await p.getByTestId("sg-screen").getByRole("button", { name: "Back" }).first().click(); await p.waitForTimeout(800); await p.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await p.getByRole("button", { name: "Sightings cards" }).click(); await p.getByTestId("sg-screen").waitFor(); await p.waitForTimeout(1000);
  await p.getByRole("tab", { name: "Packs" }).click(); await p.waitForTimeout(800);
  check("the Packs tab shows the odds", /Card 5[\s\S]*Rare/.test(await p.getByTestId("sg-pack-odds").textContent()));
  check("…and the goals", (await p.getByTestId("sg-goal").count()) > 3);
  await p.getByTestId("sg-pack-odds").scrollIntoViewIfNeeded();
  await p.screenshot({ path: "tests/browser/.run/sc/sg-odds.png" });
  await p.getByRole("tab", { name: "Collection" }).click(); await p.waitForTimeout(1500);
  check("the collection shows your variants", (await p.getByTestId("sg-variants").getByRole("button", { name: /Shimmer Black Dog/ }).count()) === 1);
  await p.getByTestId("sg-variants").getByRole("button").first().click(); await p.waitForTimeout(1500);
  await p.screenshot({ path: "tests/browser/.run/sc/sg-shimmer.png" });
  await p.getByRole("dialog", { name: "Card", exact: true }).click({ position: { x: 10, y: 10 } }); await p.waitForTimeout(400);
  await A.call(M, "devGiveCard", { card: "mothman~nightvision" });
  await p.getByTestId("sg-screen").getByRole("button", { name: "Back" }).first().click(); await p.waitForTimeout(800); await p.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await p.getByRole("button", { name: "Sightings cards" }).click(); await p.getByTestId("sg-screen").waitFor(); await p.waitForTimeout(1000);
  await p.getByRole("tab", { name: "Collection" }).click(); await p.waitForTimeout(1500);
  await p.getByTestId("sg-variants").getByRole("button", { name: /Night Vision Mothman/ }).click(); await p.waitForTimeout(1500);
  await p.screenshot({ path: "tests/browser/.run/sc/sg-nightvision.png" });
  await p.getByRole("dialog", { name: "Card", exact: true }).click({ position: { x: 10, y: 10 } }); await p.waitForTimeout(400);
}

// Packs from wins: the first win against each computer opponent.
const w1 = (await A.call(M, "claimSoloWin", { level: "rookie" })).ok;
const w2 = (await A.call(M, "claimSoloWin", { level: "rookie" })).ok;
check("a first win against the Junior Ranger earns a pack, once", w1.pack === true && w2.pack === false);
const colA = (await A.call(C, "myCollection")).ok;
check("…counted in the packs", colA.packs.bonus.solo === 1 && colA.packs.bonus.bought === 3); // two at the counter, one from Ben

// A win against a friend counts toward a pack.
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "sightings" })).ok;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
const starters = await p.evaluate(async () => (await import("/src/lib/sightings/cards.ts")).STARTERS.map((s) => s.cards));
const BP = "/src/lib/board-play.ts";
await A.call(BP, "playGame", { id: made.id, move: { t: "sg-deck", cards: starters[0], name: "Woods" } });
await B.call(BP, "playGame", { id: made.id, move: { t: "sg-deck", cards: starters[1], name: "Water" } });
await A.call(BP, "playGame", { id: made.id, move: { t: "sg", m: { t: "keep" } } });
await B.call(BP, "playGame", { id: made.id, move: { t: "sg", m: { t: "keep" } } });
const end = await B.call(BP, "playGame", { id: made.id, move: { t: "sg", m: { t: "concede" } } });
check("a friend game ends", !end.err && !end.ok?.error, end);
check("…and Ana's win counts toward a pack (1 of 3)", (await A.call(C, "myCollection")).ok.packs.bonus.wins === 1);
check("…Ben's loss doesn't", (await B.call(C, "myCollection")).ok.packs.bonus.wins === 0);

check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
process.exit(fails ? 1 : 0);
