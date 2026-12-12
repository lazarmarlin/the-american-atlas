// Explorer mode: the Explorer chip shows ghost towns, ruins, lost landmarks and old rail lines across
// the country, ringed by whether you can go (private ones only when asked), with a key. A ghost
// town's card says whether you can go and why, its story, the golden hour, and before you go; a lost
// landmark's has a compass to where it stood.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
// Standing a little way from where Downing Stadium stood (Randall's Island, New York).
const HERE = { latitude: 40.7915, longitude: -73.9275 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: HERE, permissions: ["geolocation"] });
const json = (r, body) => r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
await ctx.route(/openfreemap/, (r) => json(r, { version: 8, sources: {}, layers: [] }));
await ctx.route(/wikipedia\.org|wikidata\.org/, (r) => json(r, { query: { geosearch: [], search: [], pages: {} }, search: [], entities: {} }));
await ctx.route(/commons\.wikimedia\.org/, (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Remy" }) }), `explorer-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.evaluate(([lat, lon]) => localStorage.setItem("atlas.last-fix", JSON.stringify({ lat, lon, t: Date.now() })), [HERE.latitude, HERE.longitude]);

// ---- The chip and the map
// A new account opens with You half up (the map's controls step aside): down to the map.
if (!(await page.getByRole("button", { name: "Explorer" }).isVisible().catch(() => false))) { await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Map/ }).click(); await page.waitForTimeout(800); }
if (await page.getByRole("button", { name: "Filters" }).count()) await page.getByRole("button", { name: "Filters" }).click();
await page.getByRole("button", { name: "Explorer" }).click(); await page.waitForTimeout(4000);
const key = page.getByRole("group", { name: "Explorer key" });
await key.locator("summary").click(); await page.waitForTimeout(300);
const keyText = await key.innerText().catch(() => "");
check("Explorer: a key with how many places, and what the rings mean", /[\d,]{4,} ghost towns, ruins, lost landmarks and old rail lines/.test(keyText) && /Public/.test(keyText) && /Tours only/.test(keyText) && /View from the road/.test(keyText) && /Check access/.test(keyText) && /Gone/.test(keyText), keyText);
const onMap = await page.evaluate(() => {
  const map = window.__atlasMap;
  const feats = map.querySourceFeatures("offer-places");
  const accs = {};
  for (const f of feats) accs[f.properties.acc ?? "none"] = (accs[f.properties.acc ?? "none"] ?? 0) + 1;
  return { n: feats.length, accs, ring: Boolean(map.getLayer("offer-rings")), kinds: [...new Set(feats.map((f) => f.properties.kind))] };
});
check("…the explorer places are on the map, each with its access ring (no private ones yet)", onMap.ring && onMap.n > 3000 && !onMap.accs.private && !onMap.accs.none && onMap.accs.public > 100 && onMap.accs.gone > 300, onMap);
check("…only explorer kinds", onMap.kinds.every((k) => ["ghost", "ruins", "lost", "railtrail", "derelict"].includes(k)), onMap.kinds);
await key.getByLabel(/Show private places/).check(); await page.waitForTimeout(1500);
const withPrivate = await page.evaluate(() => window.__atlasMap.querySourceFeatures("offer-places").filter((f) => f.properties.acc === "private").length);
check(`…show private places: they come up too (${withPrivate})`, withPrivate > 50, withPrivate);
await page.reload(); await page.waitForTimeout(4500);
if (!(await page.getByRole("button", { name: "Explorer" }).isVisible().catch(() => false))) { await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Map/ }).click(); await page.waitForTimeout(800); }
check("…the key starts folded to one line (after a reload)", (await page.getByRole("group", { name: "Explorer key" }).evaluate((d) => d.open).catch(() => null)) === false);
check("…and explorer mode stays on after a reload", (await page.getByRole("button", { name: "Explorer", pressed: true }).count()) === 1 || (await page.evaluate(() => localStorage.getItem("atlas.explorer"))) === "1");

// ---- Tap an explorer marker on the map: its card, with whether you can go and how far it is
await page.waitForFunction(() => window.__atlasMap?.loaded?.(), null, { timeout: 30000 }).catch(() => {});
const pt = await page.evaluate(async () => {
  const map = window.__atlasMap;
  const bodie = (await (await import("/src/lib/atlas-model.ts")).usPlaces("ghost")).find((p) => p.name === "Bodie");
  map.jumpTo({ center: [bodie.lon, bodie.lat], zoom: 11 });
  await new Promise((r) => map.once("idle", r));
  // Up near the top, clear of the sheet.
  const box = map.getCanvas().getBoundingClientRect();
  const want = 320 - box.top;
  map.panBy([0, map.project([bodie.lon, bodie.lat]).y - want], { duration: 0 });
  await new Promise((r) => map.once("idle", r));
  const p = map.project([bodie.lon, bodie.lat]);
  const x = box.left + p.x, y = box.top + p.y;
  const under = document.elementFromPoint(x, y);
  return { x, y, under: under?.tagName + "." + String(under?.className).slice(0, 40), feats: map.queryRenderedFeatures([p.x, p.y]).map((f) => f.layer.id).slice(0, 6) };
});
await page.waitForTimeout(1500);
await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(2000);
// The short card's line, or (opened whole) the Exploring section.
const peekText = (await page.getByTestId("explorer-peek").first().innerText().catch(() => "")) || (await page.getByTestId("explorer-section").first().innerText().catch(() => ""));
check("tap a ghost town's marker: its card opens, Public and how far from you", /Public/.test(peekText) && /[\d,]+ mi west of you/.test(peekText), peekText || pt);
check("…it's Bodie's card", (await page.getByRole("heading", { name: "Bodie" }).count()) > 0);
await page.getByRole("button", { name: "Show the whole card" }).first().click().catch(() => {}); await page.waitForTimeout(1000);
check("…the whole card: Exploring, with the distance", /mi west of you/.test(await page.getByTestId("explorer-distance").first().innerText().catch(() => "")));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);

// ---- A ghost town's card, opened from a Place finder board
const make = (kind, title) => page.evaluate(async ([kind, title]) => (await import("/src/lib/boards.ts")).createBoard({ data: { kind, title } }), [kind, title]);
const boards = page.getByRole("dialog", { name: "Boards" });
async function openFromFinder(title, where, kindLabel, search, name) {
  await make("finder", title);
  await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500);
  await boards.getByRole("button", { name: new RegExp(title) }).first().click(); await page.waitForTimeout(2500);
  await boards.getByRole("button", { name: /^Where:/ }).click(); await page.waitForTimeout(400);
  await page.getByRole("option", { name: new RegExp(`^${where}`) }).click(); await page.waitForTimeout(800);
  await boards.getByRole("button", { name: /^Kind of place:/ }).click(); await page.waitForTimeout(400);
  await page.getByRole("option", { name: new RegExp(`^${kindLabel}`) }).click(); await page.waitForTimeout(1500);
  await boards.getByLabel("Search by name").fill(search);
  await page.waitForTimeout(1200);
  const row = boards.getByRole("list", { name: "What it found" }).getByRole("listitem").filter({ hasText: name }).first();
  await row.getByRole("button").first().click(); await page.waitForTimeout(800);
  await row.getByRole("button", { name: "On the map" }).click(); await page.waitForTimeout(3000);
}
// Old photos of Bodie, set ahead (the real lookup goes to the Library of Congress and Commons).
const dot = (color) => page.evaluate((color) => { const c = document.createElement("canvas"); c.width = 160; c.height = 120; const g = c.getContext("2d"); g.fillStyle = color; g.fillRect(0, 0, 160, 120); return c.toDataURL("image/png"); }, color);
const bodieFirst = await page.evaluate(async () => (await (await import("/src/lib/atlas-model.ts")).usPlaces("ghost")).find((p) => p.name === "Bodie").id);
const oldOnes = [
  { src: await dot("#8a7a60"), year: 1890, title: "Main Street, Bodie", credit: "Library of Congress", link: "https://www.loc.gov/item/95507666/", source: "loc" },
  { src: await dot("#6a5a40"), year: 1935, title: "Bodie church", credit: "Historic American Buildings Survey, Library of Congress", link: "https://www.loc.gov/pictures/collection/hh/", source: "habs" },
];
check("seed Bodie's old photos (dev)", (await page.evaluate(async ([placeId, photos]) => (await import("/src/lib/then-now.ts")).devOldPhotos({ data: { placeId, photos } }).then(() => true, (e) => String(e)), [bodieFirst, oldOnes])) === true);
await openFromFinder("Ghosts", "California", "Ghost towns", "Bodie", "Bodie");
const section = page.getByTestId("explorer-section").first();
await section.waitFor({ timeout: 10000 }).catch(() => {});
let text = await section.innerText().catch(() => "");
check("Bodie's card: Public, and why (the state historic park)", (await section.getByTestId("access-badge").innerText().catch(() => "")) === "Public" && /Bodie State Historic Park/.test(text), text.slice(0, 400));
check("…its story: founded in 1876", /Founded in 1876/.test(text), text.slice(0, 400));
check("…the golden hour today (or tomorrow morning), in the phone's time", /Golden hour (today|tomorrow morning): \d{1,2}:\d\d/.test(text), text);
await section.getByText("Before you go").click(); await page.waitForTimeout(300);
check("…and before you go: the hazards and how to leave it", /Mine shafts/.test(await section.innerText()) && /Take only photos/.test(await section.innerText()));
// ---- Then and now
const tn = section.getByTestId("then-now");
check("then and now: the oldest photo first, with its year and who holds it", /1890 · Library of Congress/.test(await tn.innerText().catch(() => "")), await tn.innerText().catch(() => ""));
check("…two old photos to pick from", (await tn.getByRole("group", { name: "Old photos" }).getByRole("button").count()) === 2);
await tn.getByRole("button", { name: "Old photo, 1935" }).click(); await page.waitForTimeout(300);
check("…pick another: its credit shows", /1935 · Historic American Buildings Survey/.test(await tn.innerText()));
const nowPng = Buffer.from(await page.evaluate(async () => { const c = document.createElement("canvas"); c.width = 400; c.height = 300; const g = c.getContext("2d"); g.fillStyle = "#3a7bd5"; g.fillRect(0, 0, 400, 300); const b = await new Promise((r) => c.toBlob(r, "image/png")); return [...new Uint8Array(await b.arrayBuffer())]; }));
await tn.getByTestId("then-now-input").setInputFiles({ name: "now.png", mimeType: "image/png", buffer: nowPng }); await page.waitForTimeout(1500);
check("…take yours: a slider between then and now", await tn.getByTestId("then-now-compare").isVisible() && (await tn.getByLabel("Slide between then and now").count()) === 1);
await tn.getByLabel("Slide between then and now").fill("10"); await page.waitForTimeout(200);
check("…slide it: the old photo covers less", /inset\(0px 90%|inset\(0 90%/.test(await tn.getByTestId("then-now-compare").locator("div").first().getAttribute("style")));
await section.screenshot({ path: "tests/browser/.run/then-now.png" });
await page.reload(); await page.waitForTimeout(4000);
await openFromFinder("Ghosts again", "California", "Ghost towns", "Bodie", "Bodie");
const tn2 = page.getByTestId("explorer-section").first().getByTestId("then-now");
await tn2.waitFor({ timeout: 10000 }).catch(() => {});
await page.waitForTimeout(800);
check("…yours is still there next time (kept on the phone)", await tn2.getByTestId("then-now-compare").isVisible().catch(() => false));
await tn2.getByRole("button", { name: "Remove mine" }).click(); await page.waitForTimeout(500);
check("…remove it: back to the old photo alone", !(await tn2.getByTestId("then-now-compare").count()) && /Take yours from the same spot/.test(await tn2.innerText()));

// ---- Condition reports
const reports = section.getByTestId("explorer-reports");
check("reports: none yet, and a way to add one", /No reports yet/.test(await reports.innerText()));
const bodieId = await page.evaluate(async () => (await (await import("/src/lib/atlas-model.ts")).usPlaces("ghost")).find((p) => p.name === "Bodie").id);
const linky = await page.evaluate(async (placeId) => (await import("/src/lib/explorer-reports.ts")).addReport({ data: { placeId, state: "standing", note: "see www.example.com" } }).then(() => "ok", (e) => String(e.message ?? e)), bodieId);
check("…a note with a link is turned away", /No links/.test(linky), linky);
await reports.getByRole("button", { name: "Report what it's like" }).click();
await reports.getByRole("button", { name: /Fenced off/ }).click();
await reports.getByLabel("A note for the next visitor").fill("Chain across the old road; walk in from the lot.");
await reports.getByRole("button", { name: "Send report" }).click(); await reports.getByRole("button", { name: /Send report|Sending/ }).waitFor({ state: "detached", timeout: 60000 }).catch(() => {});
text = await reports.innerText();
check("…yours goes up, newest first, with the note", /Fenced off/.test(text) && /Chain across the old road/.test(text) && /You/.test(text), text);
check("…and the next visitor is warned first: fenced off, don't go in", /Fenced off.*says the latest report.*Don't go in/s.test(await reports.getByTestId("report-warning").innerText().catch(() => "")));
const again = await page.evaluate(async (placeId) => (await import("/src/lib/explorer-reports.ts")).addReport({ data: { placeId, state: "standing", note: "" } }).then(() => "ok", (e) => String(e.message ?? e)), bodieId);
check("…one report a place a day", /reported on this place today/.test(again), again);
await reports.getByRole("button", { name: "Delete my report" }).click(); await page.waitForTimeout(1200);
check("…delete yours: gone, and so is the warning", /No reports yet/.test(await reports.innerText()) && !(await reports.getByTestId("report-warning").count()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);

// ---- A lost landmark: where it stood
await openFromFinder("Lost", "New York", "Lost landmarks", "Downing", "Downing Stadium");
const lost = page.getByTestId("explorer-section").first();
await lost.waitFor({ timeout: 10000 }).catch(() => {});
text = await lost.innerText().catch(() => "");
check("Downing Stadium: Gone, stand where it stood; demolished", (await lost.getByTestId("access-badge").innerText().catch(() => "")) === "Gone" && /Demolished/.test(text), text.slice(0, 400));
await lost.getByRole("button", { name: "Find where it stood" }).click(); await page.waitForTimeout(2500);
const stood = await lost.getByTestId("where-it-stood").innerText().catch(() => "");
check(`…Find where it stood: how far, and an arrow (${stood.replace(/\n/g, " ")})`, /\d+ ft that way|[\d.]+ mi that way/.test(stood), stood);
await ctx.setGeolocation({ latitude: 40.79389, longitude: -73.92417 }); await page.waitForTimeout(1500);
await lost.getByRole("button", { name: "Update where I am" }).click(); await page.waitForTimeout(1500);
check("…on the spot: you're standing where it stood", /standing where it stood/.test(await lost.getByTestId("where-it-stood").innerText().catch(() => "")));
// ---- Badges and explorer bingo
const badges = await page.evaluate(async () => (await import("/src/lib/badges.ts")).listBadgeProgress().then((b) => b.filter((x) => x.group === "Explorer").map((x) => x.name)));
check(`explorer badges: ghost towns by state, ruins, lost landmarks, rail trails (${badges.length})`, badges.includes("Five ghost towns in Nevada") && badges.some((n) => /ruin/i.test(n)) && badges.some((n) => /lost landmark/i.test(n)) && badges.some((n) => /rail trail/i.test(n)) && badges.some((n) => /ghost town/i.test(n)), badges.slice(0, 12));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await make("bingo", "Ghost bingo");
await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500);
await boards.getByRole("button", { name: /Ghost bingo/ }).first().click(); await page.waitForTimeout(2000);
await boards.getByRole("group", { name: "Deck" }).getByRole("button", { name: "Explorer" }).click(); await page.waitForTimeout(1500);
const cells = await boards.locator(".grid-cols-5 button").allInnerTexts();
check("explorer bingo: an Explorer deck, all things you see from outside", cells.length === 25 && cells.filter((c) => /Rusted car|Faded painted sign|Collapsed roof|Mailbox still standing|Broken window|Mine headframe|Chimney standing alone|Rail tracks|Tumbleweed|Ghost sign on brick|Outhouse|Trestle|Ore cart|Wagon wheel|Saloon front|Doorway to nowhere/.test(c)).length >= 3 && !cells.some((c) => /Cop with someone pulled over|Waffle House/.test(c)), cells);
await boards.locator(".grid-cols-5 button").first().click(); await page.waitForTimeout(1500);
check("…once a square's marked, the deck stays", await boards.getByRole("group", { name: "Deck" }).getByRole("button", { name: "Road trip" }).isDisabled());
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
