// The Explorer board: abandoned places within a drive (places you can go first, with access badges),
// each one's story and where to research its history, Keep, and the plan: steps and notes.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
// Near Bodie, California.
const HERE = { latitude: 38.25, longitude: -119.1 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: HERE, permissions: ["geolocation"] });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/wikipedia\.org|wikidata\.org/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ query: { geosearch: [], search: [], pages: {} }, search: [], entities: {} }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Remy" }) }), `explore-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.evaluate(([lat, lon]) => localStorage.setItem("atlas.last-fix", JSON.stringify({ lat, lon, t: Date.now() })), [HERE.latitude, HERE.longitude]);

// Start one from Boards.
await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500);
const boards = page.getByRole("dialog", { name: "Boards" });
if (!(await boards.getByTestId("board-starters").count())) { await boards.getByRole("button", { name: "New board" }).click(); await page.waitForTimeout(300); } await boards.getByTestId("board-starters").getByRole("button", { name: /^Explorer/ }).first().click(); await page.waitForTimeout(3500);
const list = boards.getByRole("list", { name: "Places to explore" });
await list.waitFor({ timeout: 15000 }).catch(() => {});
let text = await boards.innerText();
check("a new Explorer board: places within 100 miles, how many you can go to", /\d+ within 100 miles · \d+ you can go to/.test(text), text.slice(0, 600));
const first = await list.getByRole("listitem").first().innerText();
check("…places you can go first (Bodie, Public)", /Bodie/.test(await list.innerText()) && /Public|Tours only|View from the road|Gone/.test(first), first);
await boards.getByRole("group", { name: "Who can go" }).getByRole("button", { name: "Allowed to go" }).click(); await page.waitForTimeout(800);
const badges = await list.locator("li").evaluateAll((lis) => lis.map((li) => li.querySelector("span.rounded-full")?.textContent));
check("…Allowed to go: no Check access or Private ones", badges.length > 0 && badges.every((b) => !/Check access|Private/.test(b ?? "")), badges.slice(0, 10));
await boards.getByRole("group", { name: "How far" }).getByRole("button", { name: "25 mi" }).click(); await page.waitForTimeout(800);
check("…25 miles: fewer", /within 25 miles/.test(await boards.innerText()));
await boards.getByRole("group", { name: "How far" }).getByRole("button", { name: "100 mi" }).click(); await page.waitForTimeout(800);
await boards.getByRole("group", { name: "Order" }).getByRole("button", { name: "Farthest first" }).click(); await page.waitForTimeout(800);
const farFirst = await list.getByRole("listitem").first().innerText();
const farMi = Number((farFirst.match(/([\d,.]+) mi/) ?? [, "0"])[1].replace(/,/g, ""));
check("Farthest first: one near the edge of the 100 miles", farMi > 50 && farMi <= 100, farFirst);
await page.screenshot({ path: "/tmp/far-explore.png" });
await boards.getByRole("group", { name: "Order" }).getByRole("button", { name: "Nearest first" }).click(); await page.waitForTimeout(800);

// Open Bodie: why you can go, its story, research links.
await list.getByRole("button", { name: /^Bodie/ }).first().click(); await page.waitForTimeout(1500);
const det = boards.getByTestId("explore-details").first();
text = await det.innerText();
check("Bodie: why you can go, and its story", /Bodie State Historic Park/.test(text) && /Founded in 1876/.test(text), text.slice(0, 400));
const links = await det.getByRole("list", { name: "Research" }).getByRole("link").evaluateAll((as) => as.map((a) => a.href));
check("…where to dig into its history: Wikipedia, old photos, old newspapers, old maps, Street View", links.length === 5 && links.some((h) => h.includes("wikipedia.org")) && links.some((h) => h.includes("loc.gov/photos")) && links.some((h) => h.includes("chronicling-america")) && links.some((h) => h.includes("topoview")) && links.some((h) => h.includes("map_action=pano")), links);
await det.getByRole("button", { name: "Keep" }).click(); await page.waitForTimeout(1500);

// The plan.
const plan = boards.getByRole("list", { name: "The plan" });
const row = plan.getByTestId("plan-row").first();
check("kept: on the plan, Want to go, with its access", /Bodie/.test(await row.innerText()) && (await row.getByRole("button", { name: "Want to go" }).getAttribute("aria-pressed")) === "true" && /Public/.test(await row.innerText()), await row.innerText());
await row.getByRole("button", { name: "Asked permission" }).click(); await page.waitForTimeout(800);
await row.getByLabel(/Notes on Bodie/).fill("Park opens 9am; $8 a person. Ask the ranger about the mill tour.");
await row.getByLabel(/Notes on Bodie/).blur(); await page.waitForTimeout(2500);
const saved = await page.evaluate(async () => { const m = await import("/src/lib/boards.ts"); const rows = await m.listBoards(); const b = rows.find((r) => r.kind === "explore"); const open = await m.openBoard({ data: { id: b.id } }); return open.doc.items.map((i) => [i.text, i.meta?.step, i.note, i.done]); });
check("…the step and the notes are kept on the board (for everyone on it)", saved.length === 1 && saved[0][1] === "ask" && /mill tour/.test(saved[0][2]) && saved[0][3] === false, saved);
await row.getByRole("button", { name: "Went" }).click(); await page.waitForTimeout(1500);
const done = await page.evaluate(async () => { const m = await import("/src/lib/boards.ts"); const b = (await m.listBoards()).find((r) => r.kind === "explore"); return (await m.openBoard({ data: { id: b.id } })).doc.items[0].done; });
check("…Went ticks it off", done === true);
await boards.screenshot({ path: "tests/browser/.run/explore-board.png" });
check("no page errors", errs.length === 0, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
