// Sightings from the Hunt: the Cards screen (collection, packs, building a deck, printing).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 40.0, longitude: -105.0 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}
const A = await person("ana");
const p = A.page;
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Map/ }).click().catch(() => {}); await p.waitForTimeout(1500);
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await p.getByRole("button", { name: "Cryptid Hunt" }).click(); await p.waitForTimeout(4000);
await p.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await p.getByRole("button", { name: "Sightings cards" }).click(); await p.getByTestId("sg-screen").waitFor({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(1000);
check("Cards opens the Sightings screen", (await p.getByTestId("sg-screen").count()) === 1);
check("…on the Play tab", (await p.getByTestId("sg-play").count()) === 1);
await p.getByRole("tab", { name: "Collection" }).click();
await p.waitForTimeout(2500);
const grid = p.getByTestId("sg-collection");
check("the whole set is shown", (await grid.getByRole("button").count()) === 452);
await p.getByRole("button", { name: "Special", exact: true }).click(); await p.waitForTimeout(1200);
check("a Special category: print variants and the four kinds of field variant", (await p.getByTestId("sg-special").count()) === 1 && (await p.getByTestId("sg-special-gold").count()) === 1 && /Migration variants/.test(await p.getByTestId("sg-special").textContent()) && /Strays/.test(await p.getByTestId("sg-special").textContent()));
await p.getByRole("button", { name: "All", exact: true }).first().click(); await p.waitForTimeout(800);
check("cards you have are marked", (await grid.getByRole("button", { name: /Black Dog, you have 2/ }).count()) === 1);
await grid.getByRole("button", { name: /^Mothman,/ }).click(); await p.waitForTimeout(800);
check("tap a card: big, with how to get it", /catch it in the Hunt, or find it in a pack/.test(await p.getByRole("dialog", { name: "Card", exact: true }).textContent()));
await p.screenshot({ path: "tests/browser/.run/sc/sg-zoom.png" });
await p.getByRole("dialog", { name: "Card", exact: true }).click({ position: { x: 10, y: 10 } }); await p.waitForTimeout(400);
await p.screenshot({ path: "tests/browser/.run/sc/sg-collection.png" });

// Packs.
await p.getByRole("tab", { name: /Packs/ }).click(); await p.waitForTimeout(800);
check("3 packs to open", /3 packs to open/.test(await p.getByTestId("sg-screen").textContent()));
await p.screenshot({ path: "/tmp/sg-packs.png" });
await p.getByTestId("sg-open-pack").click({ timeout: 8000 }); await p.waitForTimeout(2500);
const pack = p.getByTestId("sg-pack");
check("a pack opens face-down", (await pack.getByRole("button", { name: "A face-down card" }).count()) === 5);
await p.getByRole("button", { name: "Turn them all" }).click(); await p.waitForTimeout(1500);
check("…turned over: five cards", (await pack.getByRole("button", { name: "A face-down card" }).count()) === 0);
await p.screenshot({ path: "tests/browser/.run/sc/sg-pack.png" });
await p.getByRole("button", { name: "Done" }).click();
// The count comes back from the server; give it time on a busy dev server.
for (let i = 0; i < 12 && !/2 packs to open/.test(await p.getByTestId("sg-screen").textContent()); i++) await p.waitForTimeout(500);
check("2 left", /2 packs to open/.test(await p.getByTestId("sg-screen").textContent()));

// Build a deck from a starter.
await p.getByRole("tab", { name: "Decks" }).click(); await p.waitForTimeout(600);
await p.getByRole("button", { name: /Fog on the Water/ }).click(); await p.waitForTimeout(1500);
const builder = p.getByTestId("sg-builder");
check("a copy of the starter: 30 cards", /30\/30/.test(await p.getByTestId("sg-deck-count").textContent()));
await builder.getByRole("button", { name: "One less Cassie" }).click();
check("take one out: 29, can't save", /29\/30/.test(await p.getByTestId("sg-deck-count").textContent()) && (await p.getByTestId("sg-save-deck").isDisabled()));
check("can't add past what you own", await builder.getByRole("button", { name: "One more Bessie" }).isDisabled());
await builder.getByRole("button", { name: "One more Cassie" }).click();
await p.getByRole("textbox", { name: "Deck name" }).fill("Lake Monsters");
await p.getByTestId("sg-save-deck").click(); await p.waitForTimeout(2500);
check("saved: it's in your decks", (await p.getByRole("button", { name: /^Lake Monsters/ }).count()) === 1);

// Rules and printing.
await p.getByRole("tab", { name: "How to play" }).click(); await p.waitForTimeout(400);
check("how to play opens on the beginner's guide", /never played a card game/.test(await p.getByTestId("sg-guide").textContent()));
check("the guide is in sections, the first one open", (await p.locator("[data-testid=sg-guide] details").count()) >= 14 && (await p.locator("[data-testid=sg-guide] details[open]").count()) === 1);
await p.getByText("Your first game, played out").click(); await p.waitForTimeout(300);
check("a section opens", await p.getByText(/Turn 7 · Ana/).isVisible());
check("its tables are drawn", (await p.locator("[data-testid=sg-guide] table").count()) >= 10);
await p.screenshot({ path: "tests/browser/.run/sc/sg-guide.png" });
await p.getByRole("tab", { name: "Quick rules" }).click(); await p.waitForTimeout(300);
check("the quick rules are there", /5 Proof/.test(await p.getByTestId("sg-rules").textContent()) && !(await p.getByTestId("sg-guide").count()));
await p.getByRole("tab", { name: "Print" }).click(); await p.waitForTimeout(400);
await p.getByLabel(/Both starter decks/).check();
const label = await p.getByTestId("sg-make-pdf").textContent();
check("print: the page count (16 card sheets, rules, guide)", /\(30 pages\)/.test(label), label);
const download = p.waitForEvent("download", { timeout: 60000 }).catch(() => null);
await p.getByTestId("sg-make-pdf").click();
const file = await download;
const pdfPath = file ? await file.path() : null;
const head = pdfPath ? (await import("node:fs")).readFileSync(pdfPath).subarray(0, 5).toString() : "";
check("print: a PDF comes out", head === "%PDF-", { head, note: await p.getByTestId("sg-print").textContent() });
const pdfPages = pdfPath ? ((await import("node:fs")).readFileSync(pdfPath).toString("latin1").match(/\/Type \/Page /g) ?? []).length : 0;
check("print: it has the pages the button said", pdfPages === 30, pdfPages);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
process.exit(fails ? 1 : 0);
