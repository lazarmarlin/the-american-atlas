// Sightings trades between friends: an offer on the game card in a chat, accepted or declined, and the
// cards move all at once (or not at all if someone's short).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "sightings" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
const M = "/src/lib/sightings/market.ts", BP = "/src/lib/board-play.ts";
await A.call(M, "devGiveCard", { card: "mothman" });
await B.call(M, "devGiveCard", { card: "jersey-devil" });
await B.call(M, "devGiveCard", { card: "jersey-devil" });
const owned = async (who) => (await who.call("/src/lib/sightings/collection.ts", "myCollection")).ok.owned;
const play = (who, move) => who.call(BP, "playGame", { id: made.id, move });

// Ana offers Mothman for Jersey Devil; Ben sees it in the chat and accepts on the card.
check("Ana sends an offer", !!(await play(A, { t: "sg-trade", give: ["mothman"], get: ["jersey-devil"] })).ok);
const p = B.page;
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("ana", { exact: true }).first().click(); await p.waitForTimeout(4000);
check("Ben sees the offer on the game card", /ana offers a trade/.test((await p.getByTestId("sg-trade").last().textContent()) ?? ""));
check("…on a card that's only the trade (no deck picking)", (await p.getByTestId("sg-trade-card-only").count()) >= 1 && (await p.getByTestId("sg-pick-deck").count()) === 0);
await p.screenshot({ path: "tests/browser/.run/sc/trade-card.png" });
await p.getByTestId("sg-offer-card").first().click(); await p.waitForTimeout(800);
check("tapping a card in the offer shows it big", (await p.getByRole("dialog", { name: "Card" }).count()) === 1 && /Mothman/.test(await p.getByRole("dialog", { name: "Card" }).textContent()));
await p.screenshot({ path: "tests/browser/.run/sc/trade-card-zoom.png" });
await p.getByRole("dialog", { name: "Card" }).click({ position: { x: 10, y: 400 } }); await p.waitForTimeout(400);
check("…and a tap closes it", (await p.getByRole("dialog", { name: "Card" }).count()) === 0);
await p.getByTestId("sg-trade-ok").last().click(); await p.waitForTimeout(3000);
const [a1, b1] = [await owned(A), await owned(B)];
check("the cards moved both ways", (a1["jersey-devil"] ?? 0) === 1 && (a1["mothman"] ?? 0) === 0 && (b1["mothman"] ?? 0) === 1 && (b1["jersey-devil"] ?? 0) === 1, { a1, b1 });
check("…and the card says so", /Traded\. The cards are in your collections/.test((await p.getByTestId("sg-trade").last().textContent()) ?? ""));

// An offer Ana can't cover: nothing moves.
await play(A, { t: "sg-trade", give: ["mothman"], get: ["jersey-devil"] });
const r = await play(B, { t: "sg-trade-ok" });
const [a2, b2] = [await owned(A), await owned(B)];
check("a trade someone can't cover is refused, and nothing moves", !!(r.err || r.ok?.error) && (a2["jersey-devil"] ?? 0) === 1 && (b2["jersey-devil"] ?? 0) === 1 && (b2["mothman"] ?? 0) === 1, { r, a2, b2 });
await play(A, { t: "sg-trade-no" });

// Ana's trade sheet opens from the card, lists her cards, and finds one by name.
const q = A.page;
await q.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await q.waitForTimeout(1500);
await q.getByText("ben", { exact: true }).first().click(); await q.waitForTimeout(4000);
await q.getByTestId("sg-trade-start").last().click(); await q.waitForTimeout(1500);
check("Ana's trade sheet lists the cards she can trade", (await q.getByTestId("sg-trade-mine").getByRole("button").count()) === 1);
await q.getByTestId("sg-trade-mine").getByRole("button").first().click();
await q.getByTestId("sg-trade-search").fill("Mothman");
await q.getByRole("button", { name: /^Ask for Mothman$/ }).click();
await q.getByTestId("sg-trade-send").click(); await q.waitForTimeout(2500);
check("…and sends an offer from it", /Your offer/.test((await q.getByTestId("sg-trade").last().textContent()) ?? ""));

// From the collection, with no game: tap a card, Trade it to a friend, pick Ben, pick what to ask for.
await q.goto(BASE + "/"); await q.waitForTimeout(3000);
await q.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Map/ }).click().catch(() => {}); await q.waitForTimeout(1500);
await q.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await q.getByRole("button", { name: "Cryptid Hunt" }).click(); await q.waitForTimeout(4000);
await q.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await q.getByRole("button", { name: "Sightings cards" }).click(); await q.getByTestId("sg-screen").waitFor({ timeout: 15000 }); await q.waitForTimeout(800);
await q.getByRole("tab", { name: "Collection" }).click(); await q.waitForTimeout(2000);
await q.getByTestId("sg-collection").getByRole("button", { name: /^Jersey Devil,/ }).click(); await q.waitForTimeout(800);
await q.getByTestId("sg-trade-card").click(); await q.waitForTimeout(1500);
await q.getByTestId("sg-trade-friend").first().click(); await q.waitForTimeout(1500);
check("the card you tapped is already in the offer", /Trade with ben/.test(await q.getByTestId("sg-trade-sheet").textContent()) && (await q.getByTestId("sg-trade-sheet").getByRole("button", { name: /^Take Jersey Devil off/ }).count()) === 1);
await q.getByTestId("sg-trade-search").fill("Mothman");
await q.getByRole("button", { name: /^Ask for Mothman$/ }).click();
await q.getByTestId("sg-trade-send").click(); await q.waitForTimeout(3000);
check("…and the offer goes to Ben's chat", (await q.getByTestId("sg-trade-sent").count()) === 1);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
