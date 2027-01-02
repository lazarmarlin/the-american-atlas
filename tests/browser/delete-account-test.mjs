// Delete my account: everything of Ana's goes from every table and from storage, she can't sign in again,
// and Ben keeps what he wrote, his boards and the group.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080", SHOTS = "tests/browser/.run/sc"; mkdirSync(SHOTS, { recursive: true });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 700)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
  const page = await ctx.newPage(); page.setDefaultTimeout(15_000); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/privacy.html").catch(() => {});
  const email = `${tag}-${stamp}@test.dev`;
  const auth = (path) => page.evaluate(async ([path, email]) => (await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) })).status, [path, email]);
  await auth("/api/auth/sign-up/email");
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { ctx, page, call, errs, auth };
}
const F = "/src/lib/friends.ts", R = "/src/lib/friend-requests.ts", M = "/src/lib/messages.ts", BD = "/src/lib/boards.ts", P = "/src/lib/board-play.ts", G = "/src/lib/chat-groups.ts", H = "/src/lib/hunt.ts", D = "/src/lib/account-delete.ts";
const [ana, ben, cal] = await Promise.all([person("Ana"), person("Ben"), person("Cal")]);
const friends = async (a, b) => b.call(R, "openLink", { code: (await a.call(R, "newFriendInvite")).ok.code });
const anaId = (await friends(ana, ben)).ok.friend.id; await friends(ana, cal); await friends(ben, cal);
const people = (await ana.call(F, "listFriends")).ok, benId = people.find((p) => p.name === "Ben").id, calId = people.find((p) => p.name === "Cal").id;
const px = await ana.page.evaluate(() => { const k = document.createElement("canvas"); k.width = k.height = 64; const g = k.getContext("2d"); g.fillStyle = "#a40"; g.fillRect(0, 0, 64, 64); return k.toDataURL("image/jpeg"); });
const to = (id) => ({ kind: "friend", id });
// A life in the app.
await ana.call("/src/lib/marks.ts", "saveMark", { id: "county:55001", name: "Adams County", category: "county", state: "WI", lat: 43.97, lon: -89.77, sys: "", paths: [], visits: [{ id: "v1", visitedOn: "2026-11-25", note: "", photo: "" }] });
await ana.call("/src/lib/photos.ts", "savePhoto", { id: `ph-${stamp}`, poiId: "county:55001", caption: "creek", takenAt: Date.now(), lat: 43.97, lon: -89.77, thumb: px, image: px });
await ana.call("/src/lib/home.ts", "setHome", { lat: 36.12, lon: -86.8, accuracy: 10, how: "map" });
await ana.call("/src/lib/star-route-save.ts", "keepStarRoute", { save: JSON.stringify({ k: "me", home: "x/0", day: 3 }), rev: 0 });
await ana.call(M, "sendToThread", { thread: to(benId), id: `m-${stamp}1`, kind: "text", body: "Sunday dinner at six" });
await ana.call(M, "sendToThread", { thread: to(benId), id: `m-${stamp}2`, kind: "photo", thumb: px, image: px, body: "" });
await ben.call(M, "sendToThread", { thread: to(anaId), id: `m-${stamp}3`, kind: "text", body: "bringing pie" });
await ben.call(M, "toggleReaction", { thread: to(anaId), id: `m-${stamp}1`, mark: "up" });
const group = (await ana.call(G, "createGroup", { name: "Natchez Trace", members: [benId, calId] })).ok.id, gt = { kind: "group", id: group };
await ana.call(M, "sendToThread", { thread: gt, id: `m-${stamp}4`, kind: "text", body: "ana in the group" });
await ben.call(M, "sendToThread", { thread: gt, id: `m-${stamp}5`, kind: "text", body: "ben in the group" });
const hers = (await ana.call(BD, "createBoard", { kind: "trip", title: "Her plan" })).ok.id; await ana.call(BD, "sendBoardTo", { id: hers, thread: to(benId), role: "edit" });
const his = (await ben.call(BD, "createBoard", { kind: "todo", title: "His list" })).ok.id; await ben.call(BD, "sendBoardTo", { id: his, thread: to(anaId), role: "edit" });
const game = (await ben.call(BD, "createBoard", { kind: "ttt", title: "Tic-tac-toe" })).ok.id; await ben.call(BD, "sendBoardTo", { id: game, thread: to(anaId) });
await ben.call(P, "playGame", { id: game, move: { t: "cell", i: 0 } }); await ana.call(P, "playGame", { id: game, move: { t: "cell", i: 4 } });
await ana.call(H, "huntState").catch(() => {});
// A fund with Ben's money in it, and a game between them with money on it.
const B = "/src/lib/bounty.ts", FU = "/src/lib/funds.ts";
await Promise.all([ana, ben].map((p) => p.call(B, "devCash", { cash: 3000 })));
await ana.call("/src/lib/hunt.ts", "devXp", { xp: 5000 });
const cash = async () => (await ben.call(B, "devCash", { cash: 0 })).ok.cash;
const c0 = await cash();
const fund = (await ana.call(FU, "createFund", { name: "Trace Fund" })).ok?.myFund?.id;
const put = await ben.call(FU, "investFund", { id: fund, amount: 200 });
const c1 = await cash();
check("Ben's $200 is in her fund", !!fund && !put.err && c0 - c1 === 200, [fund, put.err, c0, c1]);
const before = (await ben.call(D, "devTraces", { id: anaId })).ok;
check("she's all over the database first", before.length > 15, before);
const files = async () => (await (await fetch("http://127.0.0.1:8098/__ctl")).json()).keys.map((k) => k.key);
const keysBefore = await files();

// On the screen.
check("nothing happens without the word", /Type delete/.test((await ana.call(D, "deleteAccount", { confirm: "yes" })).err ?? ""));
await ana.page.goto(BASE + "/?settings=account");
const box = ana.page.getByTestId("delete-account");
await box.getByRole("button", { name: "Delete my account…" }).click();
const dialog = ana.page.getByRole("dialog", { name: "Delete your account?" });
const go = dialog.getByRole("button", { name: "Delete my account" });
check("the button waits for the word", await go.isDisabled());
await ana.page.screenshot({ path: `${SHOTS}/delete-account.png` });
await dialog.getByRole("textbox").fill("Delete");
const t0 = Date.now(); await go.click();
await ana.page.waitForURL((u) => !/settings/.test(u.href), { timeout: 30_000 }).catch(() => {});
await ana.page.getByRole("button", { name: /^Continue with|Sign in|email/i }).first().waitFor({ timeout: 15_000 }).catch(() => {});
console.log("    took", Date.now() - t0, "ms");
await ana.page.screenshot({ path: `${SHOTS}/after-delete.png` });
check("signed out, and nothing of hers on the phone", (await ana.page.evaluate(async () => [(await (await fetch("/api/auth/get-session")).json())?.user ?? null, Object.keys(localStorage).filter((k) => /user|trail|chat|star-route/i.test(k) && localStorage.getItem(k)?.length > 40)])).flat().filter(Boolean).length === 0);
check("she can't sign in again", (await ana.auth("/api/auth/sign-in/email")) === 401);

const left = (await ben.call(D, "devTraces", { id: anaId })).ok;
// Left on purpose: what Ben wrote to her, and his own boards and read marker, which hold only an id nobody has.
const allowed = new Set(["messages.to_id", "message_reads.thread", "boards.doc", "board_play.state", "chat_presence.thread", "game_nudges.thread", "game_nudges.id", "board_play.closed_by"]);
check("nothing of hers is left in any table", left.every((t) => allowed.has(t)), left.filter((t) => !allowed.has(t)));
console.log("    still has her id:", left.join(", "));

// Ben's side.
const chat = (await ben.call(M, "listThread", { thread: to(anaId) })).ok ?? [];
check("Ben keeps what he wrote, and only that", chat.some((m) => m.body === "bringing pie") && chat.every((m) => !["Sunday dinner at six"].includes(m.body) && m.id !== `m-${stamp}2`), chat.map((m) => [m.id, m.kind, m.body]));
const row = (await ben.call(M, "messageBoard")).ok.find((x) => x.thread.id === anaId);
check("under past chats, as a deleted account", row?.past === true && row.title === "Deleted account", row);
check("…which can't be added again", (await ben.call(M, "threadStanding", { thread: to(anaId) })).ok?.gone === true && /deleted/.test((await ben.call(R, "askAgain", { id: anaId })).err ?? ""));
const gm = (await ben.call(M, "listThread", { thread: gt })).ok ?? [];
check("the group carries on without her messages", gm.some((m) => m.body === "ben in the group") && !gm.some((m) => m.body === "ana in the group"), gm.length);
check("…and someone else has it now", (await cal.call(G, "listGroups")).ok?.length === 1);
check("her board's gone, his is still his", !!(await ben.call(BD, "openBoard", { id: hers })).err && (await ben.call(BD, "openBoard", { id: his })).ok?.title === "His list");
const g = (await ben.call(P, "openGame", { id: game })).ok;
check("their game's called off", !!g?.closed && !g.state.end, g);
check("she's off his friends list", (await ben.call(F, "listFriends")).ok?.length === 1);
check("her fund paid Ben back", Math.abs((await cash()) - c0) <= 2, [c0, c1, await cash()]);
const keysAfter = await files();
const dropped = keysBefore.filter((k) => !keysAfter.includes(k));
check("her files are gone from storage", dropped.some((k) => k.startsWith("photo/")) && dropped.some((k) => k.startsWith("chat/")), dropped);
check("no page errors", !ana.errs.length && !ben.errs.length, [...ana.errs, ...ben.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
