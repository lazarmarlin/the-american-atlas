// "Not sure where to go?" on a Trip plan: how long, what you are into, places you have not been,
// with the AI on or off; adding a destination puts its places on the trip.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
// Charleston, West Virginia.
const HERE = { latitude: 38.35, longitude: -81.63 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: HERE, permissions: ["geolocation"] });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/wikipedia\.org|wikidata\.org/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ query: { geosearch: [], search: [], pages: {} }, search: [], entities: {} }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Remy" }) }), `trips-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.evaluate(([lat, lon]) => localStorage.setItem("atlas.last-fix", JSON.stringify({ lat, lon, t: Date.now() })), [HERE.latitude, HERE.longitude]);

await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500);
const boards = page.getByRole("dialog", { name: "Boards" });
if (!(await boards.getByTestId("board-starters").count())) { await boards.getByRole("button", { name: "New board" }).click(); await page.waitForTimeout(300); }
await boards.getByTestId("board-starters").getByRole("button", { name: /^Trip plan/ }).first().click(); await page.waitForTimeout(2000);
check("a Trip plan asks: not sure where to go?", (await boards.getByTestId("trip-ideas-open").count()) === 1);
await boards.getByTestId("trip-ideas-open").click(); await page.waitForTimeout(500);
const ideas = boards.getByTestId("trip-ideas");
check("…how long, what you're into, and the AI is a choice", (await ideas.getByRole("group", { name: "How long" }).getByRole("button").count()) === 6 && (await ideas.getByRole("group", { name: "What you're into" }).getByRole("button").count()) === 10 && (await ideas.getByTestId("trip-ideas-ai").count()) === 1);

// Without the AI.
await ideas.getByRole("button", { name: "A weekend" }).click();
await ideas.getByRole("button", { name: /Waterfalls, beaches, lakes/ }).click();
await ideas.getByRole("button", { name: /Ghost towns and ruins/ }).click();
if (await ideas.getByRole("button", { name: "Start from where I am" }).count()) { await ideas.getByRole("button", { name: "Start from where I am" }).click(); await page.waitForTimeout(1500); }
await ideas.getByTestId("trip-ideas-go").click();
for (let i = 0; i < 40 && !(await boards.getByTestId("trip-idea").count()); i++) await page.waitForTimeout(500);
const cards = boards.getByTestId("trip-idea");
const n = await cards.count();
const first = n ? await cards.first().innerText() : "";
check(`without the AI: ${n} places to go, each with why and how far`, n >= 3 && /places? you haven't been/.test(first) && /away/.test(first), first);
check("…none are the AI's", (await boards.getByTestId("trip-idea-ai").count()) === 0);
await page.screenshot({ path: "/tmp/trip-ideas-plain.png" });
const name = (await cards.first().locator("p").first().innerText()).trim();
await cards.first().getByTestId("trip-idea-add").click(); await page.waitForTimeout(1200);
const stops = await boards.locator("ol li").count();
check(`adding ${name} puts its places on the trip (${stops} stops)`, stops >= 3 && /Added/.test(await cards.first().getByTestId("trip-idea-add").innerText()));

// With the AI.
await ideas.getByTestId("trip-ideas-ai").check();
check("…with the AI on, there's room to say more", (await ideas.getByTestId("trip-ideas-note").count()) === 1);
await ideas.getByTestId("trip-ideas-note").fill("quiet places, good hikes");
await ideas.getByTestId("trip-ideas-go").click();
for (let i = 0; i < 40 && !(await boards.getByTestId("trip-idea-ai").count()); i++) await page.waitForTimeout(500);
const aiN = await boards.getByTestId("trip-idea-ai").count();
const sent = JSON.parse((await import("node:fs")).readFileSync("tests/browser/.run/claude-trip.json", "utf8"));
const asked = sent.messages[0].content;
check(`with the AI: its ${aiN} picks come first, each with why`, aiN === 2 && /Picked for you/.test(await cards.first().innerText()) && (await boards.getByText("More ideas").count()) === 1);
check("…it was told the length, the interests, the note and the history, and only these places", /Trip length: A weekend/.test(asked) && /Waterfalls/.test(asked) && /quiet places, good hikes/.test(asked) && /- id /.test(asked) && /Only choose from the list/.test(sent.system), asked.slice(0, 400));
await page.screenshot({ path: "/tmp/trip-ideas-ai.png" });
check("the AI setting is remembered", await page.evaluate(() => localStorage.getItem("atlas-trip-ideas-ai") === "1"));
check("no page errors", errs.length === 0, errs);
await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
