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
const A = await person("ana"), B = await person("ben"), C = await person("cy");
for (const P of [B, C]) await P.call("/src/lib/friends.ts", "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const friends = (await A.call("/src/lib/friends.ts", "listFriends")).ok;
const bId = friends.find((f) => f.name === "ben").id, cId = friends.find((f) => f.name === "cy").id;
const G = "/src/lib/board-play.ts";
const card = (P) => P.page.locator("div.text-ink", { has: P.page.getByText("Mad Libs", { exact: true }) }).last();

// ---- In the Games list
const kinds = await A.page.evaluate(async () => (await import("/src/lib/boards.ts")).BOARD_KINDS.filter((k) => k.cats.includes("games")).map((k) => k.id));
check("Mad Libs is one of the chat games", kinds.includes("madlibs"), kinds);

// ---- Taking turns in a chat
const mad = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "madlibs" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: mad.id, thread: { kind: "friend", id: bId }, role: "check" });
await A.openChat("ben"); await B.openChat("ana"); await A.page.waitForTimeout(3000);
const mA = card(A), mB = card(B);
await mA.scrollIntoViewIfNeeded(); await A.page.waitForTimeout(1000);
check("Ana: pick a story, three to choose from", (await mA.getByText("Pick a story").count()) === 1, await mA.innerText());
check("…taking turns, with Ben, by default", (await mA.getByRole("radio", { name: /Take turns/ }).getAttribute("aria-checked")) === "true" && /You and ben trade words/.test(await mA.innerText()));
await mA.getByRole("button", { name: /^All \d+/ }).click(); await A.page.waitForTimeout(400);
check("browse all: kinds of story to pick from", (await mA.getByRole("tab").count()) >= 10);
await mA.getByRole("tab", { name: "Cryptids & spooky" }).click(); await A.page.waitForTimeout(300);
await mA.getByRole("button", { name: /Bigfoot Sighting/ }).click(); await A.page.waitForTimeout(2000);
let st = (await A.call(G, "openGame", { id: mad.id })).ok.state;
check("picked Bigfoot Sighting, taking turns", st.tale !== null && st.mode === "turns", st);
const blanks = await A.page.evaluate(async (tale) => { const M = await import("/src/lib/madlibs.ts"); return M.taleBlanks(M.TALES[tale].s); }, st.tale);
check("Ana picked it, so Ben goes first", /Waiting for ben/.test(await mA.innerText()), await mA.innerText());
await mB.scrollIntoViewIfNeeded(); await B.page.waitForTimeout(3500);
check("Ben: asked for the first word, with a hint", (await mB.getByText(/^A time of day$/i).count()) === 1 || (await mB.locator("label").first().innerText()).length > 0, await mB.innerText());
// Back and forth till it's done: Ben types in the box, Ana too.
let turn = [B, mB], other = [A, mA];
for (let n = 0; n < blanks.length; n++) {
  const [P, m] = turn;
  await m.scrollIntoViewIfNeeded();
  const box = m.getByPlaceholder("Type a word");
  await box.waitFor({ timeout: 8000 }).catch(() => {});
  if (!(await box.count())) { await P.page.waitForTimeout(3000); }
  await box.fill(n === 0 ? "midnight" : `word${n}`); await box.press("Enter"); await P.page.waitForTimeout(1400);
  if (n === 0) {
    const seenA = (await A.call(G, "openGame", { id: mad.id })).ok.state.words;
    check("Ana can't see Ben's word yet", seenA[0] === "" && (await B.call(G, "openGame", { id: mad.id })).ok.state.words[0] === "midnight");
  }
  [turn, other] = [other, turn];
}
await A.page.waitForTimeout(3500); await B.page.waitForTimeout(3500);
const storyA = mA.getByRole("article");
check("done: the story's read out on both phones", (await storyA.count()) === 1 && /midnight/.test(await storyA.innerText()) && (await mB.getByRole("article").count()) === 1);
check("…the words picked out, with who put them in", (await storyA.locator("mark").count()) >= blanks.length && /Words by/.test(await storyA.innerText()));
await A.page.screenshot({ path: "tests/browser/.run/sc/madlibs-story.png" });

// ---- Share it with Cy
await mA.getByRole("button", { name: "Share" }).click(); await A.page.waitForTimeout(1500);
const sheet = A.page.getByRole("dialog").last();
await sheet.getByText("cy", { exact: true }).first().click(); await A.page.waitForTimeout(300);
await sheet.getByRole("button", { name: /^Send/ }).last().click(); await A.page.waitForTimeout(3000);
const cyThread = (await C.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: (await C.call("/src/lib/friends.ts", "listFriends")).ok[0].id } })).ok;
const sent = (cyThread.messages ?? cyThread).find?.((m) => m.kind === "board");
check("Cy gets a Mad Libs board in their chat", sent?.board?.kind === "madlibs", cyThread);
const copy = sent ? (await C.call(G, "openGame", { id: sent.board.id })).ok : null;
check("…with the whole story, done", copy?.state.done === true && copy.state.words[0] === "midnight" && copy.state.tale === st.tale, copy?.state);
check("…a copy: the game in Ana and Ben's chat is untouched", (await A.call(G, "openGame", { id: mad.id })).ok.state.done === true);
await C.openChat("ana"); await C.page.waitForTimeout(4000);
const cyCard = C.page.getByRole("article", { name: /The story: Bigfoot Sighting/ });
await cyCard.scrollIntoViewIfNeeded().catch(() => {});
check("Cy sees it as a story card: the story, who wrote it, and Make your own", (await cyCard.count()) === 1 && /midnight/.test(await cyCard.innerText()) && /ben/.test(await cyCard.innerText()) && !/Someone/.test(await cyCard.innerText()) && (await C.page.getByRole("button", { name: "Make your own" }).count()) === 1);
check("…no game frame or picker on the card", (await C.page.getByText("Pick a story").count()) === 0 && (await C.page.getByRole("button", { name: "Another one" }).count()) === 0);
await C.page.screenshot({ path: "tests/browser/.run/sc/madlibs-card.png" });
const cyAgain = sent ? await C.call(G, "playGame", { id: sent.board.id, move: { t: "again" } }) : null;
check("Cy can start their own from it (and it's a game again)", cyAgain?.ok?.state?.tale === null && cyAgain.ok.state.past.length === 1 && cyAgain.ok.state.shared === false, cyAgain);

// ---- Another one, solo
await mA.getByRole("button", { name: "Another one" }).click(); await A.page.waitForTimeout(2000);
await mA.getByRole("radio", { name: /Just me/ }).click();
await mA.locator("button.border-line.bg-bg").first().click(); await A.page.waitForTimeout(2000);
st = (await A.call(G, "openGame", { id: mad.id })).ok.state;
check("solo: Ana fills it all in", st.mode === "solo" && st.teller !== undefined && (await mA.getByPlaceholder("Type a word").count()) === 1);
await mB.scrollIntoViewIfNeeded(); await B.page.waitForTimeout(3500);
check("…Ben just waits to read it", (await mB.getByPlaceholder("Type a word").count()) === 0 && /filling in a story/.test(await mB.innerText()), await mB.innerText());
check("earlier stories kept", /Earlier stories \(1\)/.test(await mA.innerText()));
check("no page errors", !A.errs.length && !B.errs.length && !C.errs.length, [...A.errs, ...B.errs, ...C.errs]);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
