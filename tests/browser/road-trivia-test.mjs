// Road trip trivia in a chat: ten questions, some about places the two have really been (from their
// map), the rest road trivia; both answer, see each other's picks after, and someone wins the round.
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
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
// Where they've been: counties in a few states, one place both went (Ana first).
const visit = (P, id, state, lat, lon, day) => P.call("/src/lib/marks.ts", "saveMark", { id, name: "x", category: "county", state, lat, lon, sys: "", paths: [], visits: [{ id: "v1", visitedOn: day, note: "", photo: "" }] });
for (const [id, st, lat, lon] of [["county:55001", "WI", 43.97, -89.77], ["county:17031", "IL", 41.84, -87.82], ["county:39049", "OH", 39.97, -83.01], ["county:21111", "KY", 38.19, -85.66]]) await visit(A, id, st, lat, lon, "2025-06-01");
for (const [id, st, lat, lon] of [["county:06037", "CA", 34.32, -118.22], ["county:04013", "AZ", 33.35, -112.49], ["county:39049", "OH", 39.97, -83.01]]) await visit(B, id, st, lat, lon, "2026-02-01");
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "roadtrivia" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
const G = "/src/lib/board-play.ts";
const first = (await A.call(G, "openGame", { id: made.id })).ok;
check("ten questions, made when it opens", first.state.qs.length === 10, first.state.qs.length);
const qsAna = first.state.qs;
check("only the first one's shown, without its answer", qsAna[0].q && qsAna[0].a === -1 && qsAna.slice(1).every((q) => q.q === ""));
// The whole round, as the server has it (both answered, so nothing's hidden from the test): check it over.
const all = [];
let state = first.state;
for (let i = 0; i < 10; i++) {
  const a = (await A.call(G, "playGame", { id: made.id, move: { t: "choose", pick: 0 } })).ok;
  const b = (await B.call(G, "playGame", { id: made.id, move: { t: "choose", pick: 1 } })).ok;
  all.push(b.state.qs[b.state.n]);
  if (i < 9) state = (await B.call(G, "playGame", { id: made.id, move: { t: "next" } })).ok.state;
}
const about = all.filter((q) => q.about === "you");
check("some questions are about their own trips", about.length >= 3, all.map((q) => q.q));
check("every question has its answer among 2–4 choices", all.every((q) => q.choices.length >= 2 && q.a >= 0 && q.a < q.choices.length), all);
const first2 = all.find((q) => /got to .* first/.test(q.q));
if (first2) check("who got there first: Ana (she went in 2025)", first2.choices[first2.a] === `@${aId}`, first2);
const states = all.find((q) => /How many states has ana/.test(q.q));
if (states) check("Ana's been to 4 states", states.choices[states.a] === "4", states);
const end = (await A.call(G, "playGame", { id: made.id, move: { t: "next" } })).ok;
check("the round ends with a winner line", end.state.end && /won|Nobody/.test(end.line), end.line);
// Another round, played by tapping in the chat.
await A.call(G, "playGame", { id: made.id, move: { t: "again" } });
await A.openChat("ben"); await B.openChat("ana"); await A.page.waitForTimeout(3000); await B.page.waitForTimeout(1000);
const card = (P) => P.page.locator("div.text-ink", { has: P.page.getByText("Road trip trivia", { exact: true }) }).last();
await card(A).scrollIntoViewIfNeeded(); await card(B).scrollIntoViewIfNeeded(); await A.page.waitForTimeout(1500);
check("in the chat: question 1 of 10", await card(A).getByText(/Question 1 of 10/).count() > 0, await card(A).innerText());
await card(A).locator("button.min-h-11").first().click(); await A.page.waitForTimeout(1000);
check("Ana sees right or not", await card(A).getByText(/Right!|Not quite\./).count() > 0);
await B.page.waitForTimeout(3500);
check("Ben's told Ana answered", await card(B).getByText("ana answered. Your turn!").count() > 0, await card(B).innerText());
await card(B).locator("button.min-h-11").nth(1).click(); await B.page.waitForTimeout(1000);
check("then Ben sees where Ana went", (await card(B).innerText()).includes("ana"));
await card(B).screenshot({ path: "tests/browser/.run/sc/game-trivia.png" });
await card(B).getByRole("button", { name: "Next question" }).click(); await B.page.waitForTimeout(1500);
check("on to question 2", await card(B).getByText(/Question 2 of 10/).count() > 0);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
