// The classic chat games in the app: each one made, sent to a friend, played a few moves on both sides
// (some by tapping the board), with a screenshot of each.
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
const G = "/src/lib/board-play.ts";
const BD = "/src/lib/boards.ts";
const thread = { kind: "friend", id: bId };
const make = async (kind) => {
  const made = (await A.call(BD, "createBoard", { kind })).ok;
  await A.call(BD, "sendBoardTo", { id: made.id, thread, role: "check" });
  return made.id;
};
const move = async (P, id, m) => (await P.call(G, "playGame", { id, move: m })).ok;
const state = async (P, id) => (await P.call(G, "openGame", { id })).ok.state;
const { page } = A;
await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500);
const boards = page.getByRole("dialog", { name: "Boards" });
const openRow = async (label) => {
  // Boards made since the list loaded: open Boards fresh.
  await page.reload(); await page.waitForTimeout(3000);
  await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1800);
  const row = boards.locator("li button", { hasText: label }).first();
  await row.scrollIntoViewIfNeeded(); await row.click(); await page.waitForTimeout(2500);
};
const back = async () => { await boards.getByRole("button", { name: "Back" }).first().click(); await page.waitForTimeout(800); };
const shot = (name) => page.screenshot({ path: `tests/browser/.run/sc/classic-${name}.png` });

// Hangman: a random place, Ben guesses.
const hang = await make("hangman");
await page.reload(); await page.waitForTimeout(3000);
await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500);
await openRow("Hangman");
await boards.getByRole("button", { name: "A random place" }).click(); await page.waitForTimeout(1500);
let s = await state(B, hang);
check("hangman: a random place picked, hidden from Ben", s.secret && /^[_ .'-]+$/.test(s.secret), s.secret);
for (const ch of "EAX") await move(B, hang, { t: "letter", ch });
await page.waitForTimeout(4500); await shot("hangman");
check("hangman: Ana sees her word and the misses", (await boards.getByTestId("hangman-word").count()) === 1 && /of 7|misses|\/7/.test(await boards.innerText()));
await back();

// Dots and boxes: Ohio's shape, a line tapped.
const dots = await make("dots");
await openRow("Dots and boxes");
await boards.getByLabel("Play on a state").selectOption("OH"); await page.waitForTimeout(1500);
check("dots: playing on Ohio", (await state(A, dots)).shape === "OH");
await boards.getByRole("button", { name: /^Line / }).first().click(); await page.waitForTimeout(1500);
s = await state(A, dots);
check("dots: a line drawn by tapping, Ben's turn", s.lines.includes("1") && s.turn === 1);
const free = [...s.lines].map((v, i) => i).filter((i) => s.lines[i] === "0");
await move(B, dots, { t: "line", i: free.find((i) => true) });
await page.waitForTimeout(4000); await shot("dots");
await back();

// Checkers: Ana taps a piece, then where it goes.
const ck = await make("checkers");
await openRow("Checkers");
await boards.getByRole("button", { name: "Red piece" }).nth(1).click(); await page.waitForTimeout(300);
await boards.getByRole("button", { name: "Move here" }).first().click(); await page.waitForTimeout(1500);
s = await state(A, ck);
check("checkers: a move by tapping", s.turn === 1 && s.last);
await shot("checkers");
await back();

// Reversi
const rv = await make("reversi");
await openRow("Reversi");
await boards.getByRole("button", { name: /^Play square/ }).first().click(); await page.waitForTimeout(1500);
check("reversi: a move by tapping", (await state(A, rv)).turn === 1);
await shot("reversi");
await back();

// Mancala
const mc = await make("mancala");
await openRow("Mancala");
await boards.getByRole("button", { name: /^Your cup 3/ }).click(); await page.waitForTimeout(1500);
s = await state(A, mc);
check("mancala: last stone in the store, another turn", s.turn === 0 && s.pits[6] === 1);
await shot("mancala");
await back();

// Memory
const mm = await make("memory");
await openRow("Memory match");
await boards.getByRole("button", { name: "Face-down card" }).first().click(); await page.waitForTimeout(1200);
await boards.getByRole("button", { name: "Face-down card" }).first().click(); await page.waitForTimeout(1500);
await shot("memory");
s = await state(B, mm);
check("memory: two cards turned over", s.up.length === 2 || s.found.includes("0"), s.up);
await back();

// Code breaker: Ana sets a random code, Ben tries.
const cb = await make("codes");
await openRow("Code breaker");
await boards.getByRole("button", { name: "Random code" }).click(); await page.waitForTimeout(1200);
await move(B, cb, { t: "try", code: [0, 1, 2, 3] });
await move(B, cb, { t: "try", code: [4, 4, 5, 5] });
await page.waitForTimeout(4000); await shot("codes");
check("codes: Ben's tries show for Ana", (await state(A, cb)).tries.length === 2);
await back();

// Word chain: the atlas checks the places.
const wc = await make("wordchain");
await openRow("Word chain");
await boards.getByPlaceholder(/Any place to start/).fill("Ohio"); await boards.getByRole("button", { name: "Say it" }).click(); await page.waitForTimeout(1500);
let r = await B.call(G, "playGame", { id: wc, move: { t: "say", text: "Narnia" } });
check("chain: a made-up place is refused", /isn't a state/.test(r.ok?.error ?? ""), r);
r = await B.call(G, "playGame", { id: wc, move: { t: "say", text: "omaha" } });
check("chain: a real one, in the atlas's spelling", r.ok?.state.words.at(-1)?.name === "Omaha", r.ok?.error);
r = await B.call(G, "playGame", { id: wc, move: { t: "say", text: "Akron", place: "Akron" } });
check("chain: not Ben's turn", /not your turn/.test(r.ok?.error ?? ""), r.ok?.error);
r = await A.call(G, "playGame", { id: wc, move: { t: "say", text: "Arizona", place: null } });
check("chain: the phone can't vouch for a place itself", r.ok?.state.words.at(-1)?.name === "Arizona");
r = await A.call(G, "playGame", { id: wc, move: { t: "say", text: "Zzyzxville", place: "Albany" } });
await page.waitForTimeout(3500); await shot("wordchain");
check("chain: a forged place name doesn't get through", /isn't a state/.test(r.ok?.error ?? "") || r.ok?.error, r.ok?.error);
await back();

// Categories: both send answers; Ana's in by the form.
const cat = await make("categories");
await openRow("Categories");
const L = (await state(A, cat)).letter;
const inputs = boards.locator("form input");
for (let i = 0; i < 5; i++) await inputs.nth(i).fill(`${L}ana${i}`);
await boards.getByRole("button", { name: "Done" }).click(); await page.waitForTimeout(1200);
check("categories: Ben can't see Ana's answers yet", (await state(B, cat)).answers[0].every((a) => a === ""));
await move(B, cat, { t: "answers", list: [`${L}ben0`, `${L}ana1`, "zz", "", `${L}ben4`] });
await page.waitForTimeout(4000); await shot("categories");
s = await state(A, cat);
check("categories: scored once both are in", s.answers[1] && Object.values(s.wins).reduce((a, b) => a + b, 0) === 1, { wins: s.wins, answers: s.answers, letter: s.letter });
await back();

// Word grid: Ana starts the clock, adds a word by typing; Ben's in by API.
const wg = await make("wordgrid");
await openRow("Word grid");
await boards.getByRole("button", { name: "Start the clock" }).click(); await page.waitForTimeout(500);
const grid = (await state(A, wg)).grid;
await shot("wordgrid");
await boards.getByRole("button", { name: /I'm done/ }).click(); await page.waitForTimeout(1200);
await move(B, wg, { t: "words", words: ["zzzz"] });
await page.waitForTimeout(4000);
check("word grid: both in, the round's done", (await state(A, wg)).words.every(Boolean) && /Round's done/.test(await boards.innerText()), grid);
await back();

// Road dice: roll, then score.
const dc = await make("dice");
await openRow("Road dice");
await boards.getByRole("button", { name: "Roll", exact: true }).click(); await page.waitForTimeout(1500);
await boards.locator("button.border-dashed").last().click(); await page.waitForTimeout(1500);
s = await state(A, dc);
check("dice: rolled and scored a box, Ben's turn", s.cards[0].filter((v) => v !== null).length === 1 && s.turn === 1);
await shot("dice");
await back();

// In the chat, compact.
await page.reload(); await page.waitForTimeout(3000);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await page.waitForTimeout(1500);
await page.getByText("ben", { exact: true }).first().click(); await page.waitForTimeout(5000);
await page.screenshot({ path: "tests/browser/.run/sc/classic-chat.png" });
check("the games show in the chat", (await page.getByText("Road dice", { exact: true }).count()) > 0);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs].slice(0, 3));
await browser.close();
console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
