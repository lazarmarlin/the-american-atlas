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
// Sacred figures: a setting on the account. Off, you don't see or pull their cards, and nobody in your
// friend games can use them.
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const P = "/src/lib/sightings/prefs.ts";
check("on unless turned off", (await A.call(P, "mySightingsPrefs")).ok?.sacred === true);
await B.call(P, "setSacredFigures", { on: false });
check("Ben turns them off", (await B.call(P, "mySightingsPrefs")).ok?.sacred === false);

// A friend game in open play (any cards), so the decks needn't be owned.
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const share = (id) => A.call("/src/lib/boards.ts", "sendBoardTo", { id, thread: { kind: "friend", id: bId }, role: "check" });
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "sightings" })).ok;
await share(made.id);
const G = "/src/lib/board-play.ts";
const play = (who, move) => who.call(G, "playGame", { id: made.id, move });
await play(A, { t: "sg-open", open: true });
const STARTER = (await A.page.evaluate(async () => (await import("/src/lib/sightings/cards.ts")).STARTERS[0].cards));
const withSacred = [...STARTER.slice(0, 29), "thunderbird"];
// Ben joins the table first, with a plain deck.
let r = await play(B, { t: "sg-deck", cards: STARTER, name: "Woods" });
check("Ben sits down with a plain deck", !r.err && !r.ok?.error, r);
r = await play(A, { t: "sg-deck", cards: withSacred, name: "Thunder" });
check("Ana can't bring a Sacred card: Ben plays without them", /ben plays without the sacred figures/i.test(r.ok?.error ?? r.err ?? ""), r.ok?.error ?? r.err);
r = await play(A, { t: "sg-deck", cards: STARTER, name: "Woods" });
check("…a deck without them is fine", !r.err && !r.ok?.error, r.ok?.error ?? r.err);

// Ben turns them back on: then Ana can (next game).
await B.call(P, "setSacredFigures", { on: true });
const made2 = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "sightings" })).ok;
await share(made2.id);
await A.call(G, "playGame", { id: made2.id, move: { t: "sg-open", open: true } });
r = await A.call(G, "playGame", { id: made2.id, move: { t: "sg-deck", cards: withSacred, name: "Thunder" } });
check("with both on, Sacred cards are fine", !r.err && !r.ok?.error, r.ok?.error ?? r.err);
// Ana turns them off while her own deck holds one: Ben's joining is stopped with why.
await A.call(P, "setSacredFigures", { on: false });
r = await B.call(G, "playGame", { id: made2.id, move: { t: "sg-deck", cards: STARTER, name: "Woods" } });
check("…and if Ana turns them off, the table says so", /sacred figures/i.test(r.ok?.error ?? r.err ?? ""), r.ok?.error ?? r.err);

// The switch on the Play tab.
const p = A.page;
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Map/ }).click().catch(() => {}); await p.waitForTimeout(1500);
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await p.getByRole("button", { name: "Cryptid Hunt" }).click(); await p.waitForTimeout(4000);
await p.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await p.getByRole("button", { name: "Sightings cards" }).click(); await p.getByTestId("sg-play").waitFor({ timeout: 15000 }); await p.waitForTimeout(1500);
check("the Play tab shows the switch, off for Ana", (await p.getByTestId("sg-sacred-toggle").isChecked()) === false);
await p.getByTestId("sg-sacred-setting").scrollIntoViewIfNeeded();
await p.screenshot({ path: "tests/browser/.run/sc/sg-sacred-setting.png" });
await p.getByRole("tab", { name: "Collection" }).click(); await p.waitForTimeout(1500);
check("off: the Sacred cards aren't in the collection", (await p.getByTestId("sg-collection").getByRole("button", { name: /^Thunderbird/ }).count()) === 0);
await p.getByRole("tab", { name: "Play", exact: true }).click(); await p.waitForTimeout(500);
await p.getByTestId("sg-sacred-toggle").click(); await p.waitForTimeout(1500);
check("turned on from the switch, the account has it", (await A.call(P, "mySightingsPrefs")).ok?.sacred === true);
await p.getByRole("tab", { name: "Collection" }).click(); await p.waitForTimeout(1500);
await p.getByTestId("sg-collection").getByRole("button", { name: /^Thunderbird/ }).first().click(); await p.waitForTimeout(1500);
await p.screenshot({ path: "tests/browser/.run/sc/sg-sacred-card.png" });
check("on: there they are", (await p.getByRole("dialog", { name: "Card", exact: true }).count()) === 1);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
process.exit(fails ? 1 : 0);
