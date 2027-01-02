// Chat games tell whoever's up next: "Your turn in tic-tac-toe", a duel pick, a twenty-questions
// question to answer; each once, opening the chat the game is in. Not the one who moved.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const page = await (await browser.newContext()).newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const G = "/src/lib/board-play.ts";
const send = async (kind) => {
  const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind })).ok;
  await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
  return made.id;
};
const notes = async (P) => (await P.call(G, "myGameNotices")).ok ?? [];

const ttt = await send("ttt");
await A.call(G, "playGame", { id: ttt, move: { t: "cell", i: 4 } });
let n = await notes(B);
check("Ben: your turn in tic-tac-toe, opening his chat with Ana", n.some((x) => x.body === "Your turn in tic-tac-toe." && x.thread === `friend:${aId}` && x.title === "ana"), n);
check("Ana (who moved) gets nothing", !(await notes(A)).length);
await B.call(G, "playGame", { id: ttt, move: { t: "cell", i: 0 } });
n = await notes(A);
check("then Ana's told it's hers, in her chat with Ben", n.some((x) => x.body === "Your turn in tic-tac-toe." && x.thread === `friend:${bId}`), n);
check("each move its own notification (new ids)", new Set([...(await notes(A)), ...(await notes(B))].map((x) => x.id)).size === 2);

const duel = await send("duel");
await A.call(G, "playGame", { id: duel, move: { t: "duel", pick: "ufo" } });
check("duel: Ben's told Ana picked", (await notes(B)).some((x) => /ana picked a fighter/.test(x.body)));
await B.call(G, "playGame", { id: duel, move: { t: "duel", pick: "bigfoot" } });
check("duel: Ana hears how the round went", (await notes(A)).some((x) => /beams Bigfoot up/.test(x.body)), await notes(A));

const tw = await send("twenty");
await A.call(G, "playGame", { id: tw, move: { t: "secret", text: "kazoo", cat: "A musical instrument" } });
check("twenty: Ben's told to ask away", (await notes(B)).some((x) => /thinking of a musical instrument/.test(x.body)));
await B.call(G, "playGame", { id: tw, move: { t: "ask", q: "Is it loud?", guess: false } });
check("twenty: Ana's told the question", (await notes(A)).some((x) => x.body === "ben asked: Is it loud?"));
await A.call(G, "playGame", { id: tw, move: { t: "answer", i: 0, a: "yes" } });
check("twenty: Ben's told the answer", (await notes(B)).some((x) => /^ana: yes/.test(x.body)), await notes(B));
check("no secret in anyone's notification", ![...(await notes(B))].some((x) => x.body.includes("kazoo")));

check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
