// Sightings, the cryptid card game: collection, packs, decks, and a match played in a chat.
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
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page, q = B.page;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;

// 1. The collection.
const col = (await A.call("/src/lib/sightings/collection.ts", "myCollection")).ok;
check("everyone owns both starter decks", col && col.owned["black-dog"] === 2 && col.owned["cassie"] === 2, col?.owned);
check("3 packs to start", col?.packs.left === 3, col?.packs);
const pack = (await A.call("/src/lib/sightings/collection.ts", "openPack")).ok;
check("a pack: 5 cards", pack?.cards.length === 5 && pack.left === 2, pack);
const after = (await A.call("/src/lib/sightings/collection.ts", "myCollection")).ok;
check("…they're yours now", pack.cards.every((id) => (after.owned[id] ?? 0) >= 1) && after.packs.opened === 1);
const starter = (await A.call("/src/lib/sightings/cards.ts", "STARTERS")).err ? null : null;
const deck = await p.evaluate(async () => (await import("/src/lib/sightings/cards.ts")).STARTERS[0].cards);
const saved = await A.call("/src/lib/sightings/collection.ts", "saveDeck", { name: "Woods copy", cards: deck });
check("save a deck of cards you own", !!saved.ok?.id, saved);
const cheat = await A.call("/src/lib/sightings/collection.ts", "saveDeck", { name: "Cheat", cards: [...deck.slice(0, 29), "mothman"] });
check("…not with cards you don't own", !!cheat.err && /enough of: Mothman/.test(cheat.err) || (after.owned.mothman ?? 0) > 0, cheat);

// 2. A game in a chat.
const madeRes = await A.call("/src/lib/boards.ts", "createBoard", { kind: "sightings" }); if (!madeRes.ok) console.log("CREATE", JSON.stringify(madeRes)); const made = madeRes.ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
const openChat = async (page, name) => { await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await page.waitForTimeout(1500); await page.getByText(name, { exact: true }).first().click(); await page.waitForTimeout(4000); };
await openChat(p, "ben"); await openChat(q, "ana");
await p.getByTestId("sightings-game").last().scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
await p.getByTestId("sightings-game").last().screenshot({ path: "tests/browser/.run/sc/sg-lobby.png" });
check("the game card says what the game is", /A card game for two/.test(await p.getByTestId("sightings-game").last().textContent()) && /Prowl/.test(await p.getByTestId("sightings-game").last().textContent()));
await p.getByTestId("sg-play-computer").last().click(); await p.getByTestId("sg-play").waitFor({ timeout: 15000 }).catch(() => {});
check("Play the computer from the game card opens the Play tab", (await p.getByTestId("sg-play").count()) === 1);
await p.getByTestId("sg-screen").getByRole("button", { name: "Back" }).first().click(); await p.waitForTimeout(600);
await p.getByTestId("sg-your-cards").last().click(); await p.getByTestId("sg-collection").waitFor({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(1500);
await p.getByTestId("sg-have-missing").click(); await p.waitForTimeout(300);
const missing = await p.getByTestId("sg-collection").getByRole("button").count();
const missingLabel = await p.getByTestId("sg-have-missing").textContent();
check("Your cards opens the collection, with the ones you're missing", missing > 0 && missingLabel === `Missing ${missing}`, { missing, missingLabel });
await p.getByTestId("sg-have-yours").click(); await p.waitForTimeout(300);
const yoursN = await p.getByTestId("sg-collection").getByRole("button").count();
check("…and the ones you have (together, all 452)", yoursN + missing === 452 && !(await p.getByTestId("sg-collection").getByRole("button", { name: /not yet/ }).count()), { yoursN, missing });
await p.screenshot({ path: "tests/browser/.run/sc/sg-yours.png" });
await p.getByTestId("sg-screen").getByRole("button", { name: "Back" }).first().click(); await p.waitForTimeout(600);
await p.getByTestId("sg-how").last().click(); await p.waitForTimeout(600);
check("How to play opens the guide", /never played a card game/.test(await p.getByTestId("sg-guide-sheet").textContent()));
await p.getByTestId("sg-guide-sheet").getByRole("button", { name: "Back" }).click(); await p.waitForTimeout(400);
let shotDecks = true;
const pickDeck = async (page, deckName) => {
  await page.getByTestId("sg-pick-deck").last().click(); await page.waitForTimeout(1200);
  if (shotDecks) { shotDecks = false; await page.screenshot({ path: "tests/browser/.run/sc/sg-decks.png" }); }
  await page.getByRole("dialog", { name: "Pick a deck" }).getByText(deckName, { exact: true }).click(); await page.waitForTimeout(2500);
};
await pickDeck(p, "Night in the Woods");
check("a deck picked: waiting on the rival", /Playing Night in the Woods/.test(await p.getByTestId("sightings-game").last().textContent()));
await p.getByTestId("sightings-game").last().screenshot({ path: "tests/browser/.run/sc/sg-lobby-2.png" });
for (let i = 0; i < 10 && !(await q.getByTestId("sg-pick-deck").count()); i++) await q.waitForTimeout(1000);
await pickDeck(q, "Fog on the Water");
// Both in: the table opens on the opening hand.
for (let i = 0; i < 12 && !(await p.getByTestId("sg-opening").count()); i++) {
  if (await p.getByTestId("sg-open-table").count()) await p.getByTestId("sg-open-table").last().click().catch(() => {});
  await p.waitForTimeout(1000);
}
check("the table opens on your opening hand", (await p.getByTestId("sg-opening").count()) === 1);
check("5 cards in it", (await p.getByTestId("sg-opening").getByRole("button").count()) - (await p.getByTestId("sg-hint-button").count()) === 5 + 2);
await p.getByRole("button", { name: "Keep", exact: true }).click(); await p.waitForTimeout(2000);
for (let i = 0; i < 12 && !(await q.getByTestId("sg-opening").count()); i++) {
  if (await q.getByTestId("sg-open-table").count()) await q.getByTestId("sg-open-table").last().click().catch(() => {});
  await q.waitForTimeout(1000);
}
await q.getByRole("button", { name: "Redraw", exact: true }).click(); await q.waitForTimeout(2500);
// Whose turn?
let first = null;
for (let i = 0; i < 10 && !first; i++) {
  await p.waitForTimeout(1000);
  if (await p.getByTestId("sg-end").count()) first = "ana";
  else if (await q.getByTestId("sg-end").count()) first = "ben";
}
check("a match: someone's turn", !!first, first);
const [x, y] = first === "ana" ? [p, q] : [q, p];
await x.screenshot({ path: "tests/browser/.run/sc/sg-table.png" });
check("hints show in a game with a friend too (behind a ?)", (await x.getByTestId("sg-hint-button").count()) === 1);
check("the clock starts at Day, under this week's sky, with the month", /Day[\s\S]*(Clear|Fog|Rain|Storm|Snow|Full Moon|Wind|Heat)[\s\S]*(January|February|March|April|May|June|July|August|September|October|November|December)/.test(await x.getByTestId("sg-clock").textContent()));
check("1 Lure on the first turn", /^1/.test((await x.getByTestId("sg-lure").textContent()).trim()));
check("you see your own hand, not theirs", (await x.getByTestId("sg-hand").getByRole("button").count()) === 5 && (await y.getByTestId("sg-hand").getByRole("button").count()) === 5);
// Play a card: a 1-cost cryptid if there is one, else spread a Rumor.
const names = await x.getByTestId("sg-hand").getByRole("button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")));
const cheap = names.find((n) => ["Will-o'-the-Wisp", "Hay-Bale Hopper", "Shusher", "Ghost Town Tumbler"].includes(n));
await x.getByTestId("sg-hand").getByRole("button", { name: cheap ?? names[0], exact: true }).first().click(); await x.waitForTimeout(400);
const acts = await x.getByTestId("sg-actions").textContent();
check("a hand card offers what it can do", /Spread as a Rumor/.test(acts), acts);
if (cheap) await x.getByTestId("sg-actions").getByRole("button", { name: /Lure it/ }).click();
else await x.getByTestId("sg-actions").getByRole("button", { name: /Spread as a Rumor/ }).click();
await x.waitForTimeout(300);
check("then it asks where", (await x.getByTestId("sg-pick").count()) === 1);
await x.getByTestId("sg-slot-me-1").click(); await x.waitForTimeout(2500);
const kind = await x.getByTestId("sg-slot-me-1").getAttribute("data-kind");
check("…and it's there", kind === (cheap ? "cryptid" : "rumor"), kind);
// The rival sees a face-down Rumor or the cryptid, never the card in your hand.
for (let i = 0; i < 8; i++) { await y.waitForTimeout(1000); if ((await y.getByTestId("sg-slot-them-1").getAttribute("data-kind")) !== "empty") break; }
const theirView = await y.getByTestId("sg-slot-them-1").getAttribute("aria-label");
check("the rival sees it (a Rumor stays secret)", cheap ? new RegExp(cheap.replace(/[-']/g, ".")).test(theirView) : /A Rumor$/.test(theirView), theirView);
await x.getByTestId("sg-end").click(); await x.waitForTimeout(2500);
for (let i = 0; i < 8 && !(await y.getByTestId("sg-end").count()); i++) await y.waitForTimeout(1000);
check("then it's the rival's turn", (await y.getByTestId("sg-end").count()) === 1);
check("…at Dusk, with a card drawn", /Dusk/.test(await y.getByTestId("sg-clock").textContent()) && (await y.getByTestId("sg-hand").getByRole("button").count()) === 6);
await y.screenshot({ path: "tests/browser/.run/sc/sg-table-2.png" });
// Leave and come back: the chat card says whose turn.
await y.getByRole("button", { name: "Leave the table" }).click(); await y.waitForTimeout(500);
await y.waitForTimeout(800);
await y.getByTestId("sightings-game").last().screenshot({ path: "tests/browser/.run/sc/sg-lobby-3.png" }).catch(() => {});
check("the chat card: your move", /Your move/.test(await y.getByTestId("sg-open-table").last().textContent()));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
process.exit(fails ? 1 : 0);
