// Sightings for stakes against a friend in a chat game: an offer, accepted (both stakes held), the game
// ends (the winner paid, less the house's tenth), called off (both back), and not without a catch.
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
const BP = "/src/lib/board-play.ts";
const play = (who, move) => who.call(BP, "playGame", { id: made.id, move });
const cash = async (who) => (await who.call("/src/lib/bounty.ts", "myWallet")).ok.cash;
const { STARTERS } = await A.page.evaluate(async () => ({ STARTERS: (await import("/src/lib/sightings/cards.ts")).STARTERS }));
const offer = await play(A, { t: "sg-stake", amount: 20 });
check("Ana offers $20 on the next game", offer.ok?.state?.stake?.amount === 20, offer);
const notSeated = await play(B, { t: "sg-stake-ok" });
check("Ben has to sit down (pick a deck) first", /Only the two players/.test(notSeated.ok?.error ?? ""), notSeated.ok?.error);
await play(A, { t: "sg-deck", cards: STARTERS[0].cards, name: STARTERS[0].name });
const go = await play(B, { t: "sg-deck", cards: STARTERS[1].cards, name: STARTERS[1].name });
check("the game starts", !!go.ok?.state?.view, go.ok?.error);
const early = await play(B, { t: "sg-stake-ok" });
check("no catch today: Ben can't take it", /without a catch/.test(early.ok?.error ?? ""), early.ok?.error);
// Both catch something (the seeded spots), and get some cash.
for (const who of [A, B]) {
  await who.page.evaluate(async () => {
    const H = { lat: 45.6366, lon: -89.4121 }; const ft = (f, lat = true) => (lat ? f / 364000 : f / (364000 * Math.cos((H.lat * Math.PI) / 180)));
    const { huntTile } = await import("/src/lib/cryptids.ts"); const tile = huntTile(H.lat, H.lon);
    const hunt = await import("/src/lib/hunt.ts");
    const spots = []; for (let i = 0; i < 40; i++) spots.push([`osm:n${320000 + i}`, i % 2 ? "woods" : "park", `Spot ${i}`, +(H.lat + ft(400 + (i % 5) * 300)).toFixed(5), +(H.lon + ft((i % 7) * 200, false)).toFixed(5)]);
    await hunt.devHuntSpots({ data: { tile, spots } });
    let n = 0;
    for (const s of spots) { if (n >= 2) break; if (await hunt.catchCryptid({ data: { tile, spot: s[0], lat: s[3], lon: s[4], accuracy: 5, county: "" } }).then(() => true, () => false)) n++; }
    await (await import("/src/lib/bounty.ts")).devCash({ data: { cash: 300 } });
  });
}
const a0 = await cash(A), b0 = await cash(B);
const ok = await play(B, { t: "sg-stake-ok" });
check("Ben takes it: the money's on", ok.ok?.state?.stake?.live === true, ok.ok?.error ?? ok);
check("both stakes held", (await cash(A)) === a0 - 20 && (await cash(B)) === b0 - 20, { a: await cash(A), b: await cash(B), a0, b0 });
const end = await play(A, { t: "sg", m: { t: "concede" } });
check("Ana concedes: the game's over", end.ok?.state?.view?.phase === "over" && !end.ok.state.stake, end.ok?.error);
check("Ben gets $38 (his $20 and her $20 less a tenth of it)", (await cash(B)) === b0 - 20 + 38, { b: await cash(B), b0 });
check("Ana's $20 is gone", (await cash(A)) === a0 - 20);
// Called off before the next game: both back.
await play(B, { t: "sg-stake", amount: 5 });
await play(A, { t: "sg-stake-ok" });
const a1 = await cash(A), b1 = await cash(B);
const off = await play(A, { t: "sg-stake-off" });
check("called off: both $5 back", !off.ok?.state?.stake && (await cash(A)) === a1 + 5 && (await cash(B)) === b1 + 5, off.ok?.error);
// On the chat card.
const p = B.page;
await play(A, { t: "sg-stake", amount: 50 });
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("ana", { exact: true }).first().click(); await p.waitForTimeout(4000);
const card = await p.getByTestId("sg-stake").last().innerText().catch(() => "");
check("Ben sees the offer on the game card", /wants to play the next game for \$50/.test(card), card);
await p.getByTestId("sg-stake").last().screenshot({ path: "tests/browser/.run/sc/friend-stake.png" }).catch(() => {});
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
