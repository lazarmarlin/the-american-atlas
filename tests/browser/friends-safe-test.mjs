// Removing a friend (the chat stays, for reading), requests and invites, and Block: the server's answers.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/privacy.html").catch(() => {});
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const F = "/src/lib/friends.ts", R = "/src/lib/friend-requests.ts", M = "/src/lib/messages.ts", B = "/src/lib/boards.ts", P = "/src/lib/board-play.ts", G = "/src/lib/chat-groups.ts";
const [ana, ben, cal] = await Promise.all([person("Ana"), person("Ben"), person("Cal")]);
const friend = (id) => ({ kind: "friend", id });
const mid = (n) => `m-${stamp}${n}`;

// ---- Requests and invites
const pub = (await ana.call(F, "myFriendCode")).ok.code;
let r = (await ben.call(R, "linkInfo", { code: pub })).ok;
check("a public link gives only the name", r?.name === "Ana" && r.photo === "" && !r.invite && r.state === "open", r);
r = await ben.call(F, "acceptFriend", { code: pub });
check("an older app opening it is told the request went", /^Request sent/.test(r.err ?? ""), r);
check("…and they aren't friends yet", (await ben.call(F, "listFriends")).ok?.length === 0 && (await ana.call(F, "listFriends")).ok?.length === 0);
r = (await ana.call(R, "friendRequests")).ok;
check("Ana has Ben's request", r?.length === 1 && r[0].name === "Ben", r);
const benId = r[0].id;
check("…and a notification for it", (await ana.call(P, "myGameNotices")).ok?.some((n) => n.title === "Friend request" && /Ben/.test(n.body)));
await ana.call(R, "answerRequest", { id: benId, yes: false });
check("declined: gone", (await ana.call(R, "friendRequests")).ok?.length === 0);
r = await ben.call(R, "openLink", { code: pub });
check("asking again straight after a no looks sent, and stays quiet", r.ok?.state === "sent" && (await ana.call(R, "friendRequests")).ok?.length === 0, r);
const inv = (await ana.call(R, "newFriendInvite")).ok.code;
r = (await ben.call(R, "openLink", { code: inv })).ok;
check("an invite adds him in one go", r?.state === "added" && (await ana.call(F, "listFriends")).ok?.[0]?.id === benId, r);
const anaId = r.friend.id;
r = await cal.call(R, "openLink", { code: inv });
check("…and only once", /used or has run out/.test(r.err ?? ""), r);
// Cal asks, Ana says yes.
await cal.call(R, "openLink", { code: pub });
const calId = (await ana.call(R, "friendRequests")).ok[0].id;
await ana.call(R, "answerRequest", { id: calId, yes: true });
check("accepted: friends both ways", (await cal.call(F, "listFriends")).ok?.[0]?.id === anaId);

// ---- Dates
await ana.call("/src/lib/marks.ts", "saveMark", { id: "county:55001", name: "Adams County", category: "county", state: "WI", lat: 43.97, lon: -89.77, sys: "", paths: [], visits: [{ id: "v1", visitedOn: "2026-11-25", note: "", photo: "" }] });
check("dates on: friends see when", (await ben.call(F, "loadFriend", { id: anaId })).ok?.recent[0]?.visitedOn === "2026-11-25");
await ana.call(R, "setFriendPrivacy", { showDates: false });
check("dates off: kept", (await ana.call(R, "friendPrivacy")).ok?.showDates === false);
check("…and the friend page has none", (await ben.call(F, "loadFriend", { id: anaId })).ok?.recent.length === 0 && (await ben.call(F, "loadFriend", { id: anaId })).ok?.places.length === 1);

// ---- Removing a friend
const px = await ana.page.evaluate(() => { const k = document.createElement("canvas"); k.width = k.height = 32; return k.toDataURL("image/jpeg"); });
await ana.call(M, "sendToThread", { thread: friend(benId), id: mid(1), kind: "text", body: "Sunday dinner at six" });
await ben.call(M, "sendToThread", { thread: friend(anaId), id: mid(2), kind: "text", body: "bringing pie" });
await ana.call(M, "sendToThread", { thread: friend(benId), id: mid(3), kind: "photo", thumb: px, image: px, body: "" });
const plan = (await ana.call(B, "createBoard", { kind: "trip", title: "Trip plan" })).ok.id;
await ana.call(B, "sendBoardTo", { id: plan, thread: friend(benId), role: "edit" });
check("Ben can open the plan while they're friends", (await ben.call(B, "openBoard", { id: plan })).ok?.title === "Trip plan");
const game = (await ana.call(B, "createBoard", { kind: "ttt", title: "Tic-tac-toe" })).ok.id;
await ana.call(B, "sendBoardTo", { id: game, thread: friend(benId) });
await ana.call(P, "playGame", { id: game, move: { t: "cell", i: 0 } });
await ben.call(P, "playGame", { id: game, move: { t: "cell", i: 4 } });
// Leaving and taking off, still friends.
const list = (await ana.call(B, "createBoard", { kind: "todo", title: "Packing" })).ok.id;
await ana.call(B, "sendBoardTo", { id: list, thread: friend(benId) });
r = await ben.call(B, "removeFromBoard", { id: list, person: anaId });
check("only the maker takes people off", !!r.err, r);
await ben.call(B, "removeFromBoard", { id: list });
check("Ben leaves a board himself", !!(await ben.call(B, "openBoard", { id: list })).err && (await ben.call(F, "listFriends")).ok?.length === 1);
const group = (await ana.call(G, "createGroup", { name: "Natchez Trace", members: [benId, calId] })).ok.id;

await ana.call(F, "removeFriend", { id: benId });
for (const [who, other, name] of [[ana, benId, "Ana"], [ben, anaId, "Ben"]]) {
  r = await who.call(M, "listThread", { thread: friend(other), media: true });
  check(`${name} can still read the chat`, r.ok?.length >= 4 && r.ok.some((m) => m.body === "bringing pie"), r.err ?? r.ok?.length);
  check(`${name} can open its photo`, !!(await who.call(M, "loadThreadPhoto", { thread: friend(other), id: mid(3) })).ok?.image);
  check(`${name} finds it in search`, (await who.call(M, "searchChats", { q: "sunday dinner" })).ok?.length === 1);
  r = await who.call(M, "sendToThread", { thread: friend(other), id: mid(name.toLowerCase()), kind: "text", body: "hello?" });
  check(`${name} can't send`, /only message a friend/.test(r.err ?? ""), r);
  check(`${name} can't react`, !!(await who.call(M, "toggleReaction", { thread: friend(other), id: mid(1), mark: "up" })).err);
  r = (await who.call(M, "messageBoard")).ok?.find((x) => x.thread.id === other);
  check(`${name} has it under past chats`, r?.past === true, r);
}
check("Ben can't open Ana's trip plan", !!(await ben.call(B, "openBoard", { id: plan })).err);
r = (await ana.call(P, "openGame", { id: game })).ok;
check("the game's called off, no result", r?.closed === "Ben" && r.line === "Called off" && !r.state.end, r);
check("…and can't be played on", /called off/.test((await ana.call(P, "playGame", { id: game, move: { t: "cell", i: 1 } })).ok?.error ?? ""));
check("still in the group together", (await ben.call(M, "sendToThread", { thread: { kind: "group", id: group }, id: mid(7), kind: "text", body: "group hello" })).ok !== undefined);
r = await ana.call(M, "deleteMessage", { thread: friend(benId), id: mid(1) });
check("deleting one in an old chat is only for you", r.ok?.removed === "you" && (await ben.call(M, "listThread", { thread: friend(anaId) })).ok?.some((m) => m.id === mid(1)), r);
await ana.call(M, "clearThread", { thread: friend(benId) });
check("Delete conversation: Ana's copy goes", (await ana.call(M, "listThread", { thread: friend(benId) })).ok?.length === 0 && !(await ana.call(M, "messageBoard")).ok?.some((x) => x.thread.id === benId));
check("…and Ben keeps his", (await ben.call(M, "listThread", { thread: friend(anaId) })).ok?.length >= 4);
check("a stranger can't read it", !!(await cal.call(M, "listThread", { thread: friend(benId) })).err);

// ---- Add again, then Block
r = await ben.call(R, "askAgain", { id: anaId });
check("Add again sends a request", (r.ok?.state === "sent" && (await ben.call(M, "threadStanding", { thread: friend(anaId) })).ok?.asked), r);
await ana.call(R, "blockPerson", { id: benId });
check("blocked: not friends, no request", (await ana.call(R, "friendRequests")).ok?.length === 0 && (await ana.call(F, "listFriends")).ok?.every((f) => f.id !== benId));
r = await ben.call(R, "openLink", { code: (await ana.call(R, "newFriendInvite")).ok.code });
check("a blocked person's told nothing", r.ok?.state === "sent" && (await ana.call(R, "friendRequests")).ok?.length === 0, r);
r = (await ana.call(M, "listThread", { thread: { kind: "group", id: group } })).ok?.find((m) => m.id === mid(7));
check("his group messages are marked to fold", r?.blocked === true, r);
await ben.call(M, "sendToThread", { thread: { kind: "group", id: group }, id: mid(8), kind: "text", body: "anyone there" });
check("…and don't notify", !(await ana.call(M, "unreadSummary")).ok?.latest.some((m) => m.id === mid(8)) && (await cal.call(M, "unreadSummary")).ok?.latest.some((m) => m.id === mid(8)));
check("he's still in the group", (await ben.call(G, "listGroups")).ok?.length === 1);
check("in Ana's blocked list", (await ana.call(R, "myBlocks")).ok?.[0]?.name === "Ben");
await ana.call(R, "unblockPerson", { id: benId });
check("unblocked", (await ana.call(R, "myBlocks")).ok?.length === 0 && (await ana.call(R, "friendRequests")).ok?.length === 0);
check("no page errors", ![ana, ben, cal].some((p) => p.errs.length), [ana, ben, cal].flatMap((p) => p.errs));
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
