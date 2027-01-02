// Draw it and battleship in a chat. Draw it: Ana picks a thing and draws it on the pad; Ben sees a
// blank canvas and Start (no clock yet, however long he waits), taps it, watches it play back and has
// a minute to guess. The game in the chat opens full screen. Battleship: both place ships (shuffled, a ship turned), take
// shots by tapping, and the other side's ships stay hidden.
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
const G = "/src/lib/board-play.ts";
const thread = { kind: "friend", id: bId };
const card = (P, label) => P.page.locator("div.text-ink", { has: P.page.getByText(label, { exact: true }) }).last();

// ---- Draw it
const draw = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "draw" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: draw.id, thread, role: "check" });
await A.openChat("ben"); await B.openChat("ana"); await A.page.waitForTimeout(3500);
const dA = card(A, "Draw it"), dB = card(B, "Draw it");
await dA.scrollIntoViewIfNeeded(); await A.page.waitForTimeout(1500);
check("Ana: three things to pick from", (await dA.locator("button.capitalize").count()) === 3, await dA.innerText());
const pickedWord = (await dA.locator("button.capitalize").nth(1).innerText()).toLowerCase();
await dA.locator("button.capitalize").nth(1).click(); await A.page.waitForTimeout(1500);
check("then the pad, with the word", (await dA.getByLabel("Drawing pad").count()) === 1 && (await dA.innerText()).toLowerCase().includes(pickedWord), pickedWord);
const pad = await dA.getByLabel("Drawing pad").boundingBox();
for (const [x0, y0, x1, y1] of [[0.2, 0.2, 0.8, 0.2], [0.8, 0.2, 0.8, 0.8], [0.2, 0.8, 0.5, 0.5]]) {
  await A.page.mouse.move(pad.x + pad.width * x0, pad.y + pad.height * y0); await A.page.mouse.down();
  for (let k = 1; k <= 10; k++) await A.page.mouse.move(pad.x + pad.width * (x0 + ((x1 - x0) * k) / 10), pad.y + pad.height * (y0 + ((y1 - y0) * k) / 10));
  await A.page.waitForTimeout(400); // held at the end, like a slow stroke: not a swipe to reply
  await A.page.mouse.up();
}
await A.page.waitForTimeout(300);
check("drawing sideways doesn't start a reply (or the message menu)", (await A.page.getByRole("button", { name: "Cancel reply" }).count()) === 0 && !/Reply to /.test(await A.page.locator("body").innerText()));
await dA.getByRole("button", { name: "Undo" }).click(); await A.page.waitForTimeout(300);
await dA.getByRole("button", { name: /Send it/ }).click(); await A.page.waitForTimeout(1500);
let sv = (await A.call(G, "openGame", { id: draw.id })).ok.state;
check("the drawing's sent: two lines (one undone)", sv.strokes?.length === 2 && sv.sentAt && sv.startedAt === null, sv.strokes?.length);
await dB.scrollIntoViewIfNeeded(); await B.page.waitForTimeout(4500);
let bText = await dB.innerText();
check("Ben: a blank canvas and Start, no drawing, no clock, nowhere to guess yet", (await dB.getByTestId("draw-start").count()) === 1 && (await dB.getByLabel("The drawing").count()) === 0 && !/\d+s left/.test(bText) && (await dB.getByLabel("Your guess").count()) === 0, bText);
const peek = (await B.call(G, "openGame", { id: draw.id })).ok.state;
check("…and his phone doesn't even get the drawing before Start", Array.isArray(peek.strokes) && peek.strokes.length === 0 && peek.startedAt === null, peek.strokes?.length);
await A.page.waitForTimeout(3000);
check("Ana: waiting for Ben to start", /Waiting for them to start/.test(await dA.innerText()) && !/\d+s left/.test(await dA.innerText()), await dA.innerText());
await dB.getByRole("button", { name: "Start", exact: true }).click(); await B.page.waitForTimeout(2000);
check("Ben: the drawing, the word's shape, the clock", (await dB.getByLabel("The drawing").count()) === 1 && /_/.test(await dB.innerText()) && /\d+s left/.test(await dB.innerText()), await dB.innerText());
check("Ben can't see the word", !(await dB.innerText()).toLowerCase().includes(pickedWord));
const px = await dB.getByLabel("The drawing").evaluate((c) => { const g = c.getContext("2d"); const d = g.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) ink++; return ink; });
check("the drawing's really drawn on Ben's phone", px > 200, px);
await dB.getByLabel("Your guess").fill("a toaster"); await dB.getByRole("button", { name: "Guess", exact: true }).click(); await B.page.waitForTimeout(1200);
check("a wrong guess shows", (await dB.innerText()).includes("a toaster"));
await dB.getByLabel("Your guess").fill(pickedWord.toUpperCase()); await dB.getByRole("button", { name: "Guess", exact: true }).click(); await B.page.waitForTimeout(1500);
check("the right one: Ben got it, the word shown", /You got it!/.test(await dB.innerText()) && (await dB.innerText()).toLowerCase().includes(pickedWord), await dB.innerText());
await dB.screenshot({ path: "tests/browser/.run/sc/game-draw.png" });
await dB.getByRole("button", { name: "Next round" }).click(); await B.page.waitForTimeout(1500);
check("next round: Ben's turn to pick", (await dB.locator("button.capitalize").count()) === 3);
// The minute runs out (the server's clock moved on, here: sent long ago).
sv = (await B.call(G, "playGame", { id: draw.id, move: { t: "word", i: 0 } })).ok.state;
sv = (await B.call(G, "playGame", { id: draw.id, move: { t: "draw", strokes: [{ c: 0, w: 2, d: "0a0a0b0b" }] } })).ok;
check("time's up isn't allowed before Start", (await A.call(G, "playGame", { id: draw.id, move: { t: "timeup" } })).ok.error);
await A.call(G, "playGame", { id: draw.id, move: { t: "start" } });
check("time's up isn't allowed early", (await A.call(G, "playGame", { id: draw.id, move: { t: "timeup" } })).ok.error);
// The game in the chat opens full screen, on the Boards page.
await dA.scrollIntoViewIfNeeded();
await dA.getByRole("button", { name: "Full screen" }).click(); await A.page.waitForTimeout(2500);
const fullBoards = A.page.getByRole("dialog", { name: "Boards" });
check("Full screen: the game opens on the Boards page", (await fullBoards.count()) === 1 && /Draw it/i.test(await fullBoards.innerText()) && /What is it\?/.test(await fullBoards.innerText()) && (await fullBoards.getByRole("button", { name: "Full screen" }).count()) === 0, (await fullBoards.innerText().catch(() => "")).slice(0, 300));
await A.page.goto(BASE + "/"); await A.page.waitForTimeout(3500); await A.openChat("ben"); await A.page.waitForTimeout(1500);

// ---- Battleship
const ships = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "ships" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: ships.id, thread, role: "check" });
await A.page.waitForTimeout(4000); await B.page.waitForTimeout(1000);
const sA = card(A, "Battleship"), sB = card(B, "Battleship");
await sA.scrollIntoViewIfNeeded(); await A.page.waitForTimeout(1500);
check("Ana: place your ships", /Place your ships/.test(await sA.innerText()), await sA.innerText());
const shipCount = async (c) => c.getByRole("button", { name: /, ship$/ }).count();
check("twelve ship squares", (await shipCount(sA)) === 12, await shipCount(sA));
const before = await sA.getByRole("button", { name: /, ship$/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")).join());
await sA.getByRole("button", { name: "Shuffle" }).click(); await A.page.waitForTimeout(300);
const after = await sA.getByRole("button", { name: /, ship$/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")).join());
check("shuffle moves them", before !== after);
await sA.getByRole("button", { name: "Ready" }).click(); await A.page.waitForTimeout(1500);
check("Ana waits for Ben", /Waiting for ben/.test(await sA.innerText()), await sA.innerText());
await sB.scrollIntoViewIfNeeded(); await B.page.waitForTimeout(4000);
await sB.getByRole("button", { name: "Ready" }).click(); await B.page.waitForTimeout(1500);
let gA = (await A.call(G, "openGame", { id: ships.id })).ok;
check("Ana can't see Ben's ships", gA.state.fleets[1].length === 0 && gA.state.fleets[0].length === 4);
await A.page.waitForTimeout(3500);
check("Ana's shot", /Your shot/.test(await sA.innerText()), await sA.innerText());
// Ana fires at A1 by tapping.
await sA.getByRole("button", { name: "A1", exact: true }).first().click(); await A.page.waitForTimeout(1500);
gA = (await A.call(G, "openGame", { id: ships.id })).ok;
check("a shot lands, then it's Ben's", gA.state.shots[0].length === 1 && gA.state.turn === 1);
await B.page.waitForTimeout(3500);
check("Ben's told where Ana fired", /fired at A1/.test(await sB.innerText()) && /Your shot/.test(await sB.innerText()), await sB.innerText());
await sB.screenshot({ path: "tests/browser/.run/sc/game-ships.png" });
// Play it out through the server: Ben fires everywhere in order, Ana too, till someone wins.
const full = (await B.call(G, "openGame", { id: ships.id })).ok;
let done = null;
for (let i = 0; i < 64 && !done; i++) {
  const b = (await B.call(G, "playGame", { id: ships.id, move: { t: "shot", i } })).ok;
  if (b.state.end) { done = b; break; }
  const a = (await A.call(G, "playGame", { id: ships.id, move: { t: "shot", i: i + 1 } })).ok;
  if (a.error) console.log("A err", a.error);
  if (a.state.end) done = a;
}
check("someone sinks them all", done?.state.end && /won/.test(done.line), done?.line);
check("…and every ship shows then", done.state.fleets.every((f) => f.length === 4));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
