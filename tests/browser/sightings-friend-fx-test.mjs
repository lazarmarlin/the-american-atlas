// Sightings with a friend: when they make several moves while your table is open, each one plays back on
// your table in order (lure, Rumor, the turn passing), not just the last.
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
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "sightings" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
const starters = await A.page.evaluate(async () => (await import("/src/lib/sightings/cards.ts")).STARTERS.map((s) => s.cards));
const BP = "/src/lib/board-play.ts";
const play = (who, move) => who.call(BP, "playGame", { id: made.id, move });
await play(A, { t: "sg-deck", cards: starters[0], name: "Woods" });
await play(B, { t: "sg-deck", cards: starters[1], name: "Water" });
await play(A, { t: "sg", m: { t: "keep" } });
await play(B, { t: "sg", m: { t: "keep" } });
const benView = async () => (await B.call(BP, "openGame", { id: made.id })).ok.state.view;
let bv = await benView();
// Ana ends her turn if it's hers, so it's Ben's.
if (bv.active !== bv.me) { await play(A, { t: "sg", m: { t: "end" } }); bv = await benView(); }
const p = A.page;
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("ben", { exact: true }).first().click(); await p.waitForTimeout(4000);
await p.getByTestId("sg-open-table").last().click(); await p.waitForTimeout(2500);
check("Ana's table is open on Ben's turn", (await p.getByTestId("sg-table").count()) === 1 && /Waiting for your rival/.test(await p.getByTestId("sg-table").textContent()));
// Ben's hand: a cryptid he can afford (with Bait if he needs it) and something to spread as a Rumor.
const benHand = bv.players[bv.me].hand.filter((h) => h.card);
const cards = await p.evaluate(async (ids) => { const m = await import("/src/lib/sightings/cards.ts"); return Object.fromEntries(ids.map((id) => [id, m.cardOf(id)])); }, benHand.map((h) => h.card));
const lure = bv.players[bv.me].lure;
const cheap = benHand.find((h) => cards[h.card].type === "cryptid" && cards[h.card].cost <= lure);
const other = benHand.find((h) => h !== cheap);
const seen = [];
const watch = setInterval(async () => {
  const c = await p.evaluate(() => ({ arrive: document.querySelectorAll(".sg-fx-arrive").length, toasts: [...document.querySelectorAll("[data-testid=sg-toast]")].map((t) => t.textContent) })).catch(() => null);
  if (c) seen.push({ t: Date.now(), ...c });
}, 200);
const r1 = cheap ? await play(B, { t: "sg", m: { t: "lure", uid: cheap.uid, slot: 1 } }) : null;
const r2 = await play(B, { t: "sg", m: { t: "rumor", uid: other.uid, slot: 2 } });
await play(B, { t: "sg", m: { t: "end" } });
// Ana's turn passes (from her other phone, say), and Ben spreads another Rumor: all before her table looks.
await play(A, { t: "sg", m: { t: "end" } });
const bv2 = await benView();
const third = bv2.players[bv2.me].hand.find((h) => h.card && h.uid !== other.uid && h.uid !== cheap?.uid);
const r3 = await play(B, { t: "sg", m: { t: "rumor", uid: third.uid, slot: bv2.players[bv2.me].slots.findIndex((x) => !x) } });
await p.waitForTimeout(14000);
clearInterval(watch);
const arrivals = seen.filter((s, i) => s.arrive && !(seen[i - 1]?.arrive)).length;
const toastTexts = new Set(seen.flatMap((s) => s.toasts));
check("Ben's moves each play out on Ana's table", arrivals >= (cheap ? 3 : 2), { arrivals, toasts: [...toastTexts], r1: r1?.err ?? r1?.ok?.error, r2: r2?.err ?? r2?.ok?.error, r3: r3?.err ?? r3?.ok?.error });
check("…one after another, not all at once", seen.some((s) => s.arrive) && !seen.some((s) => s.arrive >= 2), seen.filter((s) => s.arrive));
check("…with what happened", [...toastTexts].some((t) => /Lured|Rumor|ben/i.test(t ?? "")), [...toastTexts]);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
process.exit(fails ? 1 : 0);
