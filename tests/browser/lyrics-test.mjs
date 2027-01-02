// The Lyrics board: add a song (its words pasted in), open it, pick lines, send them to a friend as
// a card; the friend's chat draws the card (song, lines, where to listen) and its preview reads well.
// (The words here are made up for the test.)
import http from "node:http";
import { chromium } from "playwright";
// A stand-in LRCLIB (made-up songs): the board looks words up there.
let asked = "";
const lrclib = http.createServer((req, res) => {
  asked = req.url;
  res.setHeader("content-type", "application/json");
  if (!req.url.startsWith("/api/search")) return res.end("[]");
  const synced = "[00:01.00] Neon on the motel sign\n[00:04.50] Vacancy tonight\n[00:08.00] Ice machine is humming low";
  res.end(JSON.stringify([
    { id: 1, trackName: "Motel Neon", artistName: "The Mile Markers", albumName: "Rest Area", duration: 201, instrumental: false, plainLyrics: null, syncedLyrics: synced },
    { id: 2, trackName: "Motel Neon", artistName: "The Mile Markers", albumName: "Live at the Diner", duration: 215, instrumental: false, plainLyrics: "dup", syncedLyrics: null },
    { id: 3, trackName: "Motel Neon (Reprise)", artistName: "The Mile Markers", albumName: "Rest Area", duration: 64, instrumental: true, plainLyrics: null, syncedLyrics: null },
  ]));
});
await new Promise((r) => lrclib.listen(8092, "127.0.0.1", r));
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, call, tab, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const WORDS = "Gravel on the county road\nDust behind the truck\n\nHeadlights on the water tower\nWe were out of luck\nSinging to the radio\nAll the way to Tucumcari";

const p = A.page;
await p.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await p.waitForTimeout(1500);
const boards = p.getByRole("dialog", { name: "Boards" });
await if (!(await boards.getByTestId("board-starters").count())) { await boards.getByRole("button", { name: "New board" }).click(); await p.waitForTimeout(300); } await boards.getByTestId("board-starters").getByRole("button", { name: /^Lyrics/ }).first().click(); await p.waitForTimeout(2500);
check("a new Lyrics board: no songs yet", /No songs yet/.test(await boards.innerText()));
await boards.getByRole("button", { name: "Add a song" }).click();
await boards.getByLabel("Song").fill("County Road Song");
await boards.getByLabel("Artist").fill("The Mile Markers");
await boards.getByLabel("Words").fill(WORDS);
await boards.getByRole("button", { name: "Save" }).click(); await p.waitForTimeout(1500);
const songText = await boards.innerText();
check("saved: the song opens, words and all, with where to listen", /County Road Song/.test(songText) && /Headlights on the water tower/.test(songText) && (await boards.getByRole("link", { name: /Spotify/ }).count()) === 1, songText.slice(0, 300));
const lyr = boards.getByRole("group", { name: "Lyrics" });
await lyr.getByRole("button", { name: "Headlights on the water tower" }).click();
await lyr.getByRole("button", { name: "We were out of luck" }).click();
check("…tap two lines: picked", (await lyr.getByRole("button", { pressed: true }).count()) === 2 && (await boards.getByRole("button", { name: "Send 2 lines" }).count()) === 1);
await boards.getByRole("button", { name: "Send 2 lines" }).click(); await p.waitForTimeout(1500);
await p.getByRole("button", { name: /ben/i }).first().click(); await p.waitForTimeout(300);
await p.getByRole("button", { name: /^Send/ }).last().click(); await p.waitForTimeout(4000);
check("…sent (and the picks clear)", /Sent 2 lines/.test(await boards.innerText()) && (await lyr.getByRole("button", { pressed: true }).count()) === 0);

// The friend's side.
const sum = (await B.call("/src/lib/messages.ts", "unreadSummary")).ok;
const prev = sum?.latest?.find((l) => /County Road/.test(l.preview))?.preview ?? "";
check("…its notification reads as the song and first line (no card details)", /County Road Song" by The Mile Markers · Headlights on the water tower/.test(prev) && !/lyrics:/.test(prev), prev);
const thread = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok ?? [];
const msg = thread.find((m) => m.kind === "text" && m.body.includes("lyrics:{"));
check("ben gets a text: the song, the two lines, and the card's line", msg && /🎵 "County Road Song" by The Mile Markers\nHeadlights on the water tower\nWe were out of luck\nlyrics:/.test(msg.body), msg?.body);
const q = B.page;
await B.tab("Friends"); await q.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await q.waitForTimeout(500);
await q.locator(".app-sheet").getByText("ana", { exact: true }).first().click(); await q.waitForTimeout(1800);
await q.getByRole("button", { name: /^Message ana/ }).click(); await q.waitForTimeout(3000);
const card = q.getByTestId("lyric-card").first();
const cardText = await card.innerText().catch(() => "");
check("…in his chat it's a card: song, artist, the lines, and where to listen", /County Road Song/.test(cardText) && /The Mile Markers/.test(cardText) && /Headlights on the water tower/.test(cardText) && /We were out of luck/.test(cardText) && /YouTube/.test(cardText) && !/lyrics:/.test(cardText), cardText);
await card.screenshot({ path: "tests/browser/.run/lyric-card.png" }).catch(() => {});
// Looking a song up (LRCLIB).
await p.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click().catch(() => {}); await p.waitForTimeout(600);
await boards.getByRole("button", { name: "Back to the songs" }).click().catch(() => {}); await p.waitForTimeout(400);
await boards.getByRole("button", { name: "Add a song" }).click();
await boards.getByLabel("Song").fill("Motel Neon"); await boards.getByLabel("Artist").fill("Mile Markers");
await boards.getByRole("button", { name: "Look up the words" }).click(); await p.waitForTimeout(2000);
const found = boards.getByRole("list", { name: "Found songs" });
const foundText = await found.innerText().catch(() => "");
check("look it up: the matches (one per song, with album and length)", (await found.getByRole("button").count()) === 2 && /Rest Area · 3:21/.test(foundText) && /Instrumental/.test(foundText) && /track_name=Motel\+Neon&artist_name=Mile\+Markers/.test(asked), { foundText, asked });
await found.getByRole("button").first().click(); await p.waitForTimeout(400);
const words = await boards.getByLabel("Words").inputValue();
check("…pick one: song, artist and words filled in (timestamps taken off)", (await boards.getByLabel("Song").inputValue()) === "Motel Neon" && (await boards.getByLabel("Artist").inputValue()) === "The Mile Markers" && words === "Neon on the motel sign\nVacancy tonight\nIce machine is humming low", words);
await boards.getByRole("button", { name: "Save" }).click(); await p.waitForTimeout(1200);
check("…saved like any song", /Vacancy tonight/.test(await boards.innerText()));
// A long one: up to 10,000 characters.
await boards.getByRole("button", { name: "Back to the songs" }).click(); await p.waitForTimeout(400);
await boards.getByRole("button", { name: "Add a song" }).click();
const LONG = Array.from({ length: 300 }, (_, i) => `Mile marker ${i + 1} and the road keeps going`).join("\n").slice(0, 9800);
await boards.getByLabel("Song").fill("The Long Way Round");
await boards.getByLabel("Words").fill(LONG);
check("a long song: the counter allows 10,000", /9,800 \/ 10,000/.test(await boards.innerText()));
await boards.getByRole("button", { name: "Save" }).click(); await p.waitForTimeout(3000);
const kept = await p.evaluate(async () => { const m = await import("/src/lib/boards.ts"); const l = await import("/src/lib/lyrics-share.ts"); const b = (await m.listBoards()).find((r) => r.kind === "lyrics"); const doc = (await m.openBoard({ data: { id: b.id } })).doc; const song = doc.items.find((i) => i.text === "The Long Way Round"); return song ? l.lyricsFromMeta(song.meta).length : -1; });
check("…all 9,800 characters kept on the server", kept === 9800, kept);
check("no page errors", A.errs.length === 0 && B.errs.length === 0, [...A.errs, ...B.errs]);
lrclib.close();
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
