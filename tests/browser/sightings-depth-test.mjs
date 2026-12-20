// The new depth: Haunt rules at the table, Proof kinds, the Play tab's report, puzzle, ladder and Road Trip,
// deck codes, albums, and a replay after a game.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(BASE + "/"); await p.waitForTimeout(2500);
await p.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "eve" }) }), `eve-${Date.now()}@test.dev`);
await p.goto(BASE + "/"); await p.waitForTimeout(3000);
await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Map/ }).click().catch(() => {}); await p.waitForTimeout(1500);
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await p.getByRole("button", { name: "Cryptid Hunt" }).click(); await p.waitForTimeout(4000);
await p.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await p.getByRole("button", { name: "Sightings cards" }).click(); await p.getByTestId("sg-screen").waitFor({ timeout: 15000 }); await p.waitForTimeout(800);
// Play tab
await p.getByRole("tab", { name: "Play", exact: true }).click(); await p.waitForTimeout(2500);
check("the field report is on the Play tab", /all week|Full Moon week/.test(await p.getByTestId("sg-report").textContent()));
check("so are today's puzzle, the ladder and the Road Trip", (await p.getByTestId("sg-puzzle-card").count()) === 1 && (await p.getByTestId("sg-ladder").count()) === 1 && (await p.getByTestId("sg-stop").count()) === 8);
await p.screenshot({ path: "/tmp/dp0.png", fullPage: true });
// The puzzle opens on a table with Proof kinds and tappable Haunts.
await p.getByTestId("sg-open-puzzle").click(); await p.waitForTimeout(3000);
check("the puzzle opens at a table", (await p.getByTestId("sg-table").count()) === 1);
check("…showing Proof by kind", (await p.getByTestId("sg-evidence").count()) === 2);
await p.getByTestId("sg-haunt-0").click(); await p.waitForTimeout(400);
check("…and a Haunt says what it does", ((await p.getByTestId("sg-haunt-tip").textContent()) ?? "").length > 20);
await p.screenshot({ path: "/tmp/dp1.png" });
await p.getByTestId("sg-scares-you").click(); await p.waitForTimeout(400);
check("a ghost counter says how close you are to Tracks", /Scare Off 2 enemy cryptids[\s\S]*once a game/.test((await p.getByTestId("sg-scares-tip-you").textContent()) ?? ""));
await p.screenshot({ path: "/tmp/dp4.png" });
await p.getByTestId("sg-scares-tip-you").click(); await p.waitForTimeout(300);
// Hold a card in your hand: it opens big, like the eye button, and doesn't get picked.
{
  const card = p.getByTestId("sg-hand").getByRole("button").first();
  const b = await card.boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); await p.waitForTimeout(500);
  const zoomed = (await p.getByRole("dialog", { name: "Card", exact: true }).count()) === 1;
  if (zoomed) await p.getByRole("dialog", { name: "Card", exact: true }).click({ position: { x: 10, y: 10 } }); await p.waitForTimeout(400);
  check("hold a card in your hand: it opens big, and isn't picked", zoomed && (await p.getByTestId("sg-actions").count()) === 0);
  await card.click(); await p.waitForTimeout(400);
  check("…a tap still picks it", (await p.getByRole("dialog", { name: "Card", exact: true }).count()) === 0);
  await card.click(); await p.waitForTimeout(300);
}
// The hint waits behind a ?.
if (await p.getByTestId("sg-hint-button").count()) {
  check("the hint waits behind a ?", (await p.getByTestId("sg-hint").count()) === 0);
  await p.screenshot({ path: "/tmp/hint-closed.png" });
  await p.getByTestId("sg-hint-button").click(); await p.waitForTimeout(300);
  check("…and opens when tapped", (await p.getByTestId("sg-hint").count()) === 1);
  await p.screenshot({ path: "/tmp/hint-opened.png" });
  await p.getByTestId("sg-hint-button").click(); await p.waitForTimeout(300);
}
await p.getByRole("button", { name: "Leave the table" }).click(); await p.waitForTimeout(1000);
await p.getByRole("tab", { name: "Collection" }).click(); await p.waitForTimeout(1500);
await p.getByRole("button", { name: "Albums", exact: true }).click(); await p.waitForTimeout(1500);
check("albums: a page a region", (await p.getByTestId("sg-album-page").count()) === 1);
await p.getByTestId("sg-album-page").screenshot({ path: "/tmp/dp2.png" });
// Deck codes
await p.getByRole("tab", { name: /Decks/ }).click(); await p.waitForTimeout(1200);
const code = await p.evaluate(async () => (await import("/src/lib/sightings/deck-code.ts")).deckCode((await import("/src/lib/sightings/cards.ts")).STARTERS[1].cards));
await p.getByTestId("sg-deck-code").fill(`Fog test: ${code}`);
await p.getByTestId("sg-deck-code-add").click(); await p.waitForTimeout(1500);
await p.screenshot({ path: "/tmp/dp3.png" });
check("a pasted code opens the deck builder with its name", (await p.getByTestId("sg-builder").count()) === 1 && (await p.getByTestId("sg-builder").getByRole("textbox").first().inputValue().catch(() => "")) !== "", await p.getByTestId("sg-builder").count());
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
