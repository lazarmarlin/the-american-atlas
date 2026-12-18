// The Place finder board: a state or the whole country, a kind of place or a name, distances and
// directions from where you are, the World's Largest tag and filter, what each place is, a list to
// keep (shown on the map from there). And the tag on a place's own card.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
// Standing in Hayward, Wisconsin (by the Giant Muskie).
const HERE = { latitude: 46.0128, longitude: -91.4846 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: HERE, permissions: ["geolocation"] });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
// Wikipedia: a made-up summary, so the test doesn't need the internet.
await ctx.route(/wikipedia\.org/, (r) => {
  const u = r.request().url();
  if (/generator=search/.test(u)) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ query: { pages: { 1: { title: "World's Largest Ball of Twine", index: 1 } } } }) });
  return r.fulfill({ contentType: "application/json", body: JSON.stringify({ type: "standard", title: "World's Largest Ball of Twine", extract: "A ball of twine in Cawker City, Kansas, still growing every August.", content_urls: { mobile: { page: "https://en.m.wikipedia.org/wiki/Twine" } } }) });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Finn" }) }), `finder-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.evaluate(([lat, lon]) => localStorage.setItem("atlas.last-fix", JSON.stringify({ lat, lon, t: Date.now() })), [HERE.latitude, HERE.longitude]);

// ---- The tag
const tags = await page.evaluate(async () => {
  const { isWorldsLargest } = await import("/src/lib/worlds-largest.ts");
  const { usPlaces } = await import("/src/lib/atlas-model.ts");
  const all = await usPlaces("roadside");
  const big = all.filter((p) => isWorldsLargest({ ...p, category: "roadside" }));
  return {
    all: all.length,
    big: big.length,
    names: big.map((p) => p.name),
    muskie: isWorldsLargest({ id: "p:roadside:WI:w984155141", name: "Giant Muskie", category: "roadside" }),
    tire: isWorldsLargest({ id: "p:roadside:MI:wiki:uniroyalgianttire", name: "Uniroyal Giant Tire", category: "roadside" }),
    otherMuskie: isWorldsLargest({ id: "p:roadside:MN:x", name: "Giant Muskie", category: "roadside" }),
    fish: isWorldsLargest({ id: "p:roadside:MN:wiki:bigfish", name: "Big Fish", category: "roadside" }),
    curly: isWorldsLargest({ id: "x", name: "World’s Largest Chair" }),
  };
});
check(`the whole country's roadside attractions load (${tags.all})`, tags.all > 200, tags.all);
check(`World's Largest: ${tags.big} of them`, tags.big >= 60 && tags.names.includes("World's Largest Ball of Twine"), tags.names.slice(0, 10));
check("…the Hayward muskie and the Uniroyal tire, though their names don't say it", tags.muskie && tags.tire);
check("…but not just any giant muskie, or the Big Fish", !tags.otherMuskie && !tags.fish);
check("…curly apostrophes too", tags.curly);

// ---- A Place finder board
const b = (await page.evaluate(async () => { const m = await import("/src/lib/boards.ts"); return m.createBoard({ data: { kind: "finder", title: "Big things" } }); }));
check("a Place finder board", b?.kind === "finder", b);
await page.getByRole("button", { name: "Boards" }).first().click().catch(() => {}); await page.waitForTimeout(800);
const opened = await page.evaluate(async (id) => { const m = await import("/src/components/boards-page.tsx"); return typeof m.BoardsPage; }, b.id);
await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500);
const boards = page.getByRole("dialog", { name: "Boards" });
await boards.getByRole("button", { name: /Big things/ }).first().click(); await page.waitForTimeout(3000);
let text = await boards.innerText();
check("starts in the state you're in, on roadside attractions, nearest first", /in Wisconsin/.test(text) && /nearest/.test(text), text.slice(0, 600));
const found = boards.getByRole("list", { name: "What it found" });
let first = await found.getByRole("listitem").first().innerText();
check("…the nearest one first: the Giant Muskie, right here, tagged World's Largest", /Giant Muskie/.test(first) && /World's Largest/.test(first) && /(Right here|mi)/.test(first), first);
const second = await found.getByRole("listitem").nth(1).innerText();
check("…the next one with how far and which way", /\d[\d,.]* mi\s*\n?\s*(N|NE|E|SE|S|SW|W|NW)\b/.test(second), second);
await page.screenshot({ path: "tests/browser/.run/sc/finder-state.png" });
await boards.getByRole("button", { name: "Farthest", exact: true }).click(); await page.waitForTimeout(800);
const far = await found.getByRole("listitem").evaluateAll((lis) => lis.slice(0, 6).map((li) => Number((li.innerText.match(/([\d,.]+) mi/) ?? [, "0"])[1].replace(/,/g, ""))));
check("Farthest: the farthest first, and on down", far[0] > 0 && far.every((m, i) => i === 0 || m <= far[i - 1]) && /farthest/.test(await boards.innerText()), far);
await page.screenshot({ path: "/tmp/far-finder.png" });
await boards.getByRole("button", { name: "Nearest", exact: true }).click(); await page.waitForTimeout(800);

// The whole country, World's Largest only.
await boards.getByRole("button", { name: /^Where:/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option", { name: /Whole country/ }).click(); await page.waitForTimeout(2500);
await boards.getByRole("button", { name: /World's Largest/ }).first().click(); await page.waitForTimeout(1500);
text = await boards.innerText();
const count = Number((/([\d,]+) places across the country/.exec(text)?.[1] ?? "0").replace(/,/g, ""));
check(`the whole country, World's Largest only: ${count} places`, count === tags.big, [count, tags.big]);
const saved = (await page.evaluate(async (id) => (await import("/src/lib/boards.ts")).openBoard({ data: { id } }), b.id)).doc.extra;
check("…the search is kept with the board (for whoever it's shared with)", saved?.scope === "US" && saved.kind === "roadside" && saved.tag === "largest", saved);
// By name.
await boards.getByLabel("Search by name").fill("twine"); await page.waitForTimeout(1200);
const twine = await found.getByRole("listitem").allInnerTexts();
check("by name: the balls of twine", twine.length >= 2 && twine.every((t) => /twine/i.test(t)), twine);
// What it is, then keep it.
// (The Kansas one: Minnesota's is "...Made By One Man".)
await found.getByRole("button", { name: /^World's Largest Ball of Twine Roadside/ }).first().click(); await page.waitForTimeout(1500);
const card = await found.getByRole("listitem").filter({ hasText: /Cawker City|No write-up/ }).first().innerText();
check("tapped: what it is (Wikipedia), points, Keep, On the map, Directions", /Cawker City/.test(card) && /Keep/.test(card) && /On the map/.test(card) && /Directions/.test(card), card);
await found.getByRole("button", { name: "Keep", exact: true }).first().click(); await page.waitForTimeout(1500);
const kept = await boards.getByRole("list", { name: "Kept places" }).innerText().catch(() => "");
check("kept: on the board's list, with how far", /Ball of Twine/.test(kept) && /mi/.test(kept), kept);
check("…saved on the board", (await page.evaluate(async (id) => (await import("/src/lib/boards.ts")).openBoard({ data: { id } }), b.id)).doc.items.some((i) => i.place?.id && /twine/i.test(i.place.name)));
await page.screenshot({ path: "tests/browser/.run/sc/finder-us.png" });
// A state, everything.
await boards.getByLabel("Search by name").fill(""); await page.waitForTimeout(500);
await boards.getByRole("button", { name: /World's Largest/ }).first().click(); await page.waitForTimeout(500);
await boards.getByRole("button", { name: /^Where:/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option", { name: /^Kansas/ }).click(); await page.waitForTimeout(1500);
await boards.getByRole("button", { name: /^Kind of place:/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option", { name: "Everything" }).click(); await page.waitForTimeout(2500);
text = await boards.innerText();
const ks = Number((/([\d,]+) places in Kansas/.exec(text)?.[1] ?? "0").replace(/,/g, ""));
check(`a state, everything: ${ks} places in Kansas`, ks > 500, text.slice(0, 400));
// By tag: dinosaurs, in Kansas, then across the country (every kind of place it fits).
await boards.getByRole("group", { name: "Tags" }).getByRole("button", { name: /Dinosaurs/ }).click(); await page.waitForTimeout(1200);
text = await boards.innerText();
const ksDinos = await found.getByRole("listitem").allInnerTexts().catch(() => []);
check(`tagged Dinosaurs, in Kansas: ${ksDinos.length}`, ksDinos.length >= 1 && ksDinos.every((t) => /Dinosaurs/.test(t)), [text.slice(0, 300), ksDinos]);
await boards.getByRole("button", { name: /^Where:/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option", { name: /Whole country/ }).click(); await page.waitForTimeout(3000);
text = await boards.innerText();
const usDinos = Number((/([\d,]+) places across the country/.exec(text)?.[1] ?? "0").replace(/,/g, ""));
const kindsSeen = new Set((await found.getByRole("listitem").allInnerTexts()).map((t) => t.split("\n")[1]?.split(" · ")[0]));
check(`…across the country: ${usDinos} places, of several kinds (${[...kindsSeen].join(", ")})`, usDinos >= 30 && kindsSeen.size >= 2, text.slice(0, 400));
const tagged = await page.evaluate(async () => {
  const { tagsFor } = await import("/src/lib/place-tags.ts");
  const t = (name, category) => tagsFor({ name, category }).map((x) => x.id);
  return {
    castle: t("Bishop's Castle", "landmark"),
    chainCastle: t("White Castle", "chain"),
    falls: t("Multnomah Falls", "waterfall"),
    ghost: t("Bodie", "ghost"),
    nps: t("Mount Rushmore National Memorial", "landmark"),
    r66: t("Route 66 Museum", "museum"),
    hof: t("Pro Football Hall of Fame", "museum"),
    diner: t("Lou Mitchell's", "diner"),
    // More than one tag, and the near-misses that used to slip in.
    many: t("Pioneer Farm Covered Bridge", "historic"),
    firstChurch: t("First Baptist Church of Wylie", "historic"),
    trail: t("Willow Creek Trail", "bridge"),
    enemyAlien: t("Kenedy Enemy Alien Detention Site, WWII", "historic"),
    ufo: t("International UFO Museum", "roadside"),
    ghostBike: t("Ghost Bike Memorial", "historic"),
    civil: t("118th PA Corn Exchange Regt", "historic"),
    president: t("Thomas Jefferson Rusk", "historic"),
    library: t("Truman Presidential Library", "museum"),
  };
});
check("tags: castles (not the burger chain), water, ghost towns (historic, not haunted), Park Service, Route 66, halls of fame, food", tagged.castle.includes("castles") && !tagged.chainCastle.includes("castles") && tagged.falls.includes("water") && tagged.ghost.includes("historic") && !tagged.ghost.includes("haunted") && tagged.nps.includes("nps") && tagged.r66.includes("route66") && tagged.hof.includes("halls") && tagged.diner.includes("food"), tagged);
await boards.getByRole("group", { name: "Tags" }).getByRole("button", { name: /Dinosaurs/ }).click(); await page.waitForTimeout(800);
check("a place can have several tags", tagged.many.length >= 3, tagged.many);
check("near-misses stay out: First Baptist (not a first), a trail (not trains), enemy-alien camps (not UFOs), ghost bikes (not haunted), a man named Jefferson (not a president)", !tagged.firstChurch.includes("oldest") && !tagged.trail.includes("trains") && !tagged.enemyAlien.includes("ufos") && !tagged.ghostBike.includes("haunted") && !tagged.president.includes("presidents"), tagged);
check("and the real ones get in: a UFO museum, a Civil War regiment, a presidential library", tagged.ufo.includes("ufos") && tagged.civil.includes("civilwar") && tagged.library.includes("presidents"), [tagged.ufo, tagged.civil, tagged.library]);
// On the map.
await boards.getByRole("list", { name: "Kept places" }).getByRole("button").first().click(); await page.waitForTimeout(2500);
const detail = await page.locator("body").innerText();
check("a kept place: shown on the map, its card tagged World's Largest, with its points", (await boards.count()) === 0 && /World's Largest Ball of Twine/.test(detail) && /🏆\s*World's Largest/.test(detail) && !/\b0 pts\b/.test(detail), detail.slice(0, 500));
await page.screenshot({ path: "tests/browser/.run/sc/finder-map.png" });
check("no page errors", !errs.length, errs);
void opened;
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
