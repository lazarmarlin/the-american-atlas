// Chat games: started from a chat's Game button they land in the chat and are played right there,
// kept up to date on both phones. Tic-tac-toe played out by tapping; the rest started and played a
// little, with a picture of each card (tests/browser/.run/sc/game-*.png).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  const email = `${tag}-${stamp}@test.dev`;
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), email);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  const openChat = async (name) => {
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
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
const card = (P, label) => P.page.locator("div.text-ink", { has: P.page.getByText(label, { exact: true }) }).last();
// Cards off screen don't keep up (on purpose): look at one first, as a person would.
const see = async (P, label) => { await card(P, label).scrollIntoViewIfNeeded().catch(() => {}); await P.page.waitForTimeout(1500); };
const shot = async (P, label, file) => {
  const c = card(P, label);
  await c.scrollIntoViewIfNeeded().catch(() => {});
  await P.page.waitForTimeout(500);
  await c.screenshot({ path: `tests/browser/.run/sc/${file}.png` }).catch((e) => console.log("shot", file, e.message));
};

// Ana starts tic-tac-toe from the chat's Game button: it goes straight into the chat.
await A.openChat("ben");
await A.page.getByRole("button", { name: "Send a photo or a place" }).click(); await A.page.waitForTimeout(500);
await A.page.getByRole("button", { name: "Game", exact: true }).click(); await A.page.waitForTimeout(1200);
check("the Game button opens on the chat games", await A.page.getByText("Four in a row", { exact: true }).count() > 0 && !(await A.page.getByText("Packing list", { exact: true }).count()));
await A.page.getByRole("button", { name: /^Tic-tac-toe/ }).click(); await A.page.waitForTimeout(3500);
check("back in the chat, the game is in it", (await card(A, "Tic-tac-toe").count()) === 1 && (await A.page.getByRole("dialog", { name: "Chat with ben" }).count()) === 1);
check("it's Ana's turn", await card(A, "Tic-tac-toe").getByText("Your turn").count() > 0);

await B.openChat("ana"); await B.page.waitForTimeout(2500);
const bt = card(B, "Tic-tac-toe");
check("Ben sees it in his chat, waiting on Ana", (await bt.count()) === 1 && (await bt.getByText("ana's turn").count()) > 0, await bt.innerText().catch(() => ""));

const tap = async (P, n) => { await card(P, "Tic-tac-toe").getByRole("button", { name: `Square ${n}` }).click(); await P.page.waitForTimeout(800); };
await tap(A, 1);
await B.page.waitForTimeout(3500);
check("Ben's card catches up by itself: his turn", await card(B, "Tic-tac-toe").getByText("Your turn").count() > 0, await card(B, "Tic-tac-toe").innerText());
await tap(B, 4); await A.page.waitForTimeout(3500);
await tap(A, 2); await B.page.waitForTimeout(3500);
await tap(B, 5); await A.page.waitForTimeout(3500);
await tap(A, 3); await B.page.waitForTimeout(3500);
check("Ana wins with three across", await card(A, "Tic-tac-toe").getByText("You win!").count() > 0);
check("Ben sees she won", await card(B, "Tic-tac-toe").getByText("ana wins").count() > 0, await card(B, "Tic-tac-toe").innerText());
await shot(B, "Tic-tac-toe", "game-ttt");
await card(B, "Tic-tac-toe").getByRole("button", { name: "Play again" }).click(); await B.page.waitForTimeout(1000);
check("again: Ben starts this time", await card(B, "Tic-tac-toe").getByText("Your turn").count() > 0);
check("the tally keeps count", /ana\s*1/.test(await card(B, "Tic-tac-toe").innerText()));

// The rest, sent from Ana's Boards (as the Game button does), then played a bit.
const send = async (kind) => {
  const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind })).ok;
  await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
  return made.id;
};
const G = "/src/lib/board-play.ts";
const four = await send("four"), duel = await send("duel"), hot = await send("hotcold"), twenty = await send("twenty"), road = await send("wyrroad"), any = await send("wyr");
// Four in a row: a few drops each, by tapping.
const drop = async (P, col) => { await see(P, "Four in a row"); await card(P, "Four in a row").getByRole("button", { name: `Column ${col}` }).first().click(); await P.page.waitForTimeout(3000); };
await A.page.reload(); await A.page.waitForTimeout(4000); await A.page.getByRole("button", { name: "Skip" }).click().catch(() => {}); await A.openChat("ben"); await A.page.waitForTimeout(3000);
await B.page.reload(); await B.page.waitForTimeout(4000); await B.page.getByRole("button", { name: "Skip" }).click().catch(() => {}); await B.openChat("ana"); await B.page.waitForTimeout(3000);
check("all seven games are in the chat", (await B.page.locator("div.text-ink").filter({ has: B.page.locator("canvas, svg, button") }).count()) >= 7);
await drop(A, 4); await drop(B, 4); await drop(A, 3); await drop(B, 5);
await B.page.waitForTimeout(2500);
const fourText = await card(B, "Four in a row").innerText();
check("four in a row: played by tapping columns, both phones agree", /ana's turn/.test(fourText), fourText);
await shot(B, "Four in a row", "game-four");

// Cryptid duel: both pick; the result shows.
await see(A, "Cryptid duel"); await see(B, "Cryptid duel");
await card(A, "Cryptid duel").getByRole("button", { name: "Bigfoot" }).click(); await A.page.waitForTimeout(800);
check("duel: Ana waits on Ben", await card(A, "Cryptid duel").getByText(/Waiting on ben/).count() > 0);
await see(B, "Cryptid duel"); await B.page.waitForTimeout(1500);
check("duel: Ben knows Ana picked, not what", await card(B, "Cryptid duel").getByText("ana picked. Your move!").count() > 0);
await card(B, "Cryptid duel").getByRole("button", { name: "Jackalope" }).click(); await B.page.waitForTimeout(1000);
check("duel: Bigfoot stomps the jackalope", await card(B, "Cryptid duel").getByText("Bigfoot stomps the jackalope").count() > 0);
await shot(B, "Cryptid duel", "game-duel");

// Hot or cold: Ana hides one (in Kansas), Ben taps far away (Maine), then nearer.
const mapTap = async (P, st, fx = 0.5, fy = 0.5) => {
  await see(P, "Hot or cold");
  const path = card(P, "Hot or cold").locator(`path[data-st="${st}"]`);
  await path.scrollIntoViewIfNeeded();
  const box = await path.boundingBox();
  await P.page.mouse.click(box.x + box.width * fx, box.y + box.height * fy); await P.page.waitForTimeout(300);
};
await mapTap(A, "KS");
await card(A, "Hot or cold").getByRole("button", { name: /Hide it here \(KS\)/ }).click(); await A.page.waitForTimeout(1000);
await B.page.waitForTimeout(3000);
check("hot or cold: Ben can't see where it is", (await B.call(G, "openGame", { id: hot })).ok.state.pin.st === "");
await mapTap(B, "ME");
await card(B, "Hot or cold").getByRole("button", { name: /Guess here \(ME\)/ }).click(); await B.page.waitForTimeout(1200);
check("hot or cold: Maine is freezing", await card(B, "Hot or cold").getByText(/Freezing/).count() > 0, await card(B, "Hot or cold").innerText());
await mapTap(B, "MO", 0.3, 0.4);
await card(B, "Hot or cold").getByRole("button", { name: /Guess here \(MO\)/ }).click(); await B.page.waitForTimeout(1200);
check("hot or cold: Missouri's warmer", await card(B, "Hot or cold").getByText(/warmer/).count() > 0, await card(B, "Hot or cold").innerText());
await shot(B, "Hot or cold", "game-hotcold");
// Fingers on the map: two pinch it in around where they are, one drags it, a tap still guesses.
{
  const map = card(B, "Hot or cold").getByTestId("hotcold-map");
  await map.scrollIntoViewIfNeeded();
  const viewOf = async () => (await map.getAttribute("data-view")).split(" ").map(Number);
  const touch = (steps) => map.evaluate(async (el, steps) => {
    const box = el.getBoundingClientRect();
    for (const [type, id, fx, fy] of steps) {
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: id === 1, clientX: box.left + box.width * fx, clientY: box.top + box.height * fy, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
  }, steps);
  const [, , w0] = await viewOf();
  // Pinch out over Missouri: fingers from 10% apart to 40% apart.
  const pinch = [["pointerdown", 1, 0.55, 0.5], ["pointerdown", 2, 0.65, 0.5]];
  for (let k = 1; k <= 8; k++) pinch.push(["pointermove", 1, 0.55 - 0.15 * (k / 8), 0.5], ["pointermove", 2, 0.65 + 0.15 * (k / 8), 0.5]);
  pinch.push(["pointerup", 2, 0.8, 0.5], ["pointerup", 1, 0.4, 0.5]);
  await touch(pinch); await B.page.waitForTimeout(300);
  const [x1, y1, w1] = await viewOf();
  check(`hot or cold: a pinch zooms in (${Math.round(w0)} wide → ${Math.round(w1)})`, w1 < w0 / 2.5 && w1 > w0 / 6, [w0, w1]);
  const drag = [["pointerdown", 1, 0.5, 0.5]];
  for (let k = 1; k <= 8; k++) drag.push(["pointermove", 1, 0.5 - 0.3 * (k / 8), 0.5 - 0.2 * (k / 8)]);
  drag.push(["pointerup", 1, 0.2, 0.3]);
  await touch(drag); await B.page.waitForTimeout(300);
  const [x2, y2, w2] = await viewOf();
  check("hot or cold: one finger drags the zoomed map (east and south), same zoom", x2 > x1 + 1 && y2 > y1 + 1 && Math.abs(w2 - w1) < 0.01, [x1, y1, x2, y2]);
  check("…and the chat left it alone (no message menu from holding the map)", !(await B.page.getByRole("button", { name: "Copy" }).count()) && !(await B.page.locator("div.z-50.fixed.inset-0").count()));
  check("…and \"Whole map\" is there to zoom back out", (await card(B, "Hot or cold").getByRole("button", { name: "Whole map" }).count()) === 1);
  // A tap (no movement) still places a guess, zoomed in.
  await touch([["pointerdown", 1, 0.5, 0.5], ["pointerup", 1, 0.5, 0.5]]); await B.page.waitForTimeout(400);
  check("hot or cold: a tap, zoomed in, still places a guess", (await card(B, "Hot or cold").getByRole("button", { name: /Guess here \([A-Z]{2}\)/ }).count()) === 1, await card(B, "Hot or cold").innerText());
  await card(B, "Hot or cold").getByRole("button", { name: "Whole map" }).click(); await B.page.waitForTimeout(300);
  check("…Whole map: back out to all of the lower 48", Math.abs((await viewOf())[2] - 795) < 0.5, await viewOf());
}

// Twenty questions: Ana thinks of a moose; Ben asks and guesses; Ana answers.
await see(A, "Twenty questions"); await see(B, "Twenty questions");
await card(A, "Twenty questions").getByRole("button", { name: "An animal" }).click();
await card(A, "Twenty questions").getByPlaceholder("What is it?").fill("moose");
await card(A, "Twenty questions").getByRole("button", { name: "That's my thing" }).click(); await A.page.waitForTimeout(1000);
// A move brings the board down to the bottom of the chat: Ben looks there.
await B.page.waitForTimeout(3000); await see(B, "Twenty questions");
check("twenty: Ben's told it's an animal", await card(B, "Twenty questions").getByText("It's an animal").count() > 0, await card(B, "Twenty questions").innerText());
check("twenty: the answer stays off Ben's phone", !(await card(B, "Twenty questions").innerText()).includes("moose"));
await card(B, "Twenty questions").getByPlaceholder(/breadbox/).fill("Does it live in the woods?");
await card(B, "Twenty questions").getByRole("button", { name: "Ask" }).click(); await B.page.waitForTimeout(1000);
await see(A, "Twenty questions"); await A.page.waitForTimeout(1500);
await card(A, "Twenty questions").getByRole("button", { name: "Yes" }).click(); await A.page.waitForTimeout(1000);
await B.page.waitForTimeout(3000);
await card(B, "Twenty questions").getByText("It's a guess").click();
await card(B, "Twenty questions").getByPlaceholder(/Your guess/).fill("a moose");
await card(B, "Twenty questions").getByRole("button", { name: "Guess" }).click(); await B.page.waitForTimeout(1000);
await A.page.waitForTimeout(3000);
await card(A, "Twenty questions").getByRole("button", { name: "Got it!" }).click(); await A.page.waitForTimeout(1000);
await B.page.waitForTimeout(3000);
check("twenty: Ben got it, and the answer shows", await card(B, "Twenty questions").getByText("You got it!").count() > 0 && (await card(B, "Twenty questions").innerText()).includes("moose"));
await shot(B, "Twenty questions", "game-twenty");

// Would you rather, both decks: Ben picks first, sees Ana's pick once she's in.
for (const label of ["Would you rather: road", "Would you rather"]) {
  const c = (P) => card(P, label);
  await see(A, label); await see(B, label);
  const sides = c(A).locator("button.min-h-24");
  await sides.nth(0).click(); await A.page.waitForTimeout(800);
  await B.page.waitForTimeout(4500); await see(B, label);
  check(`${label}: Ben's told Ana picked, not which`, await c(B).getByText("ana picked. Your turn!").count() > 0, await c(B).innerText());
  await c(B).locator("button.min-h-24").nth(0).click(); await B.page.waitForTimeout(1000);
  check(`${label}: same pick!`, await c(B).getByText("Same pick!").count() > 0);
  await shot(B, label, label === "Would you rather" ? "game-wyr" : "game-wyrroad");
}

// The Boards list says how each one stands.
const list = (await A.call("/src/lib/boards.ts", "listBoards")).ok;
const line = (kind) => list.find((b) => b.kind === kind)?.summary;
check("boards list: lines for games", line("duel") === "1–0, first to 3" && line("twenty") === "ben got it" && line("four") === "Your turn" && line("ttt") === "ben's turn", list.map((b) => [b.kind, b.summary]));

await see(B, "Cryptid duel"); await B.page.screenshot({ path: "tests/browser/.run/sc/game-chat.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
