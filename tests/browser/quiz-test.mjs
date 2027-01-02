// General trivia: alone on a board (straight through), and in a chat (pick a topic, both answer).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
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
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  const openChat = async (name) => {
    await tab("Friends"); await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat };
}
const A = await person("ana"), B = await person("ben");
for (const P of [B]) await P.call("/src/lib/friends.ts", "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const friends = (await A.call("/src/lib/friends.ts", "listFriends")).ok;
const bId = friends.find((f) => f.name === "ben").id;
const G = "/src/lib/board-play.ts";
const card = (P) => P.page.locator("div.text-ink", { has: P.page.getByText("Trivia", { exact: true }) }).last();

// ---- Alone, on a board: pick a topic, ten questions, no waiting on anyone.
const solo = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "quiz" })).ok;
let g = (await A.call(G, "openGame", { id: solo.id })).ok;
check("a new trivia board: pick a topic", g.state.k === "quiz" && !g.state.topic && g.line === "Picking a topic", g.line);
g = (await A.call(G, "playGame", { id: solo.id, move: { t: "topic", topic: "geography", level: "any" } })).ok;
check("picked geography: the server deals ten", g.state.qs.length === 10 && g.state.qs[0].choices.length >= 2, g.state);
check("…the answer stays hidden till you answer", g.state.qs[0].a === -1 && g.state.qs[1].q === "");
let right = 0;
for (let n = 0; n < 10; n++) {
  g = (await A.call(G, "playGame", { id: solo.id, move: { t: "choose", pick: 0 } })).ok;
  if (g.state.score[g.me] > right) right = g.state.score[g.me];
  g = (await A.call(G, "playGame", { id: solo.id, move: { t: "next" } })).ok;
}
check("alone: straight through, no waiting", g.state.end === true && g.state.score[g.me] === right, g.state.score);
g = (await A.call(G, "playGame", { id: solo.id, move: { t: "again" } })).ok;
check("another round, same topic: ten new ones", g.state.qs.length === 10 && g.state.topic === "geography" && g.state.seen.length === 20);

// ---- In a chat: Ana picks a topic on screen, both answer.
const quiz = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "quiz" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: quiz.id, thread: { kind: "friend", id: bId }, role: "check" });
await A.openChat("ben"); await B.openChat("ana"); await A.page.waitForTimeout(3000);
const qA = card(A), qB = card(B);
await qA.scrollIntoViewIfNeeded(); await A.page.waitForTimeout(800);
check("Ana: topics to pick, and how hard", (await qA.getByRole("button", { name: "Science & nature" }).count()) === 1 && (await qA.getByRole("radio", { name: "Hard" }).count()) === 1, await qA.innerText());
check("…crediting where the questions come from", /Open Trivia DB/.test(await qA.innerText()));
await qA.getByRole("radio", { name: "Easy" }).click();
await qA.getByRole("button", { name: "Science & nature" }).click(); await A.page.waitForTimeout(2500);
check("a question on screen", /Question 1 of 10/i.test(await qA.innerText()) && /Science & nature/i.test(await qA.innerText()), await qA.innerText());
const st = (await B.call(G, "openGame", { id: quiz.id })).ok.state;
check("easy science it is", st.topic === "science" && st.level === "easy");
await qA.locator("button.rounded-xl").first().click(); await A.page.waitForTimeout(1500);
check("Ana answered: waiting on Ben", /Waiting on the others/.test(await qA.innerText()) && (await qA.getByRole("button", { name: "Next question" }).isDisabled()));
await qB.scrollIntoViewIfNeeded(); await B.page.waitForTimeout(3500);
check("Ben: same question, ana answered, his turn", /Question 1 of 10/i.test(await qB.innerText()) && /answered\. Your turn/.test(await qB.innerText()), await qB.innerText());
await qB.locator("button.rounded-xl").nth(1).click(); await B.page.waitForTimeout(1500);
check("both in: Next question for Ben", !(await qB.getByRole("button", { name: "Next question" }).isDisabled()));
await A.page.screenshot({ path: "tests/browser/.run/sc/quiz.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
