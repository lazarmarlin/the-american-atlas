import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("lazar"), B = await person("taylor");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const tId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const A_TO = { kind: "friend", id: tId };
const tag = async (P) => (await P.call("/src/lib/boards.ts", "openBoard", { id: plates.id })).ok.me;
const BK = "/src/lib/boards.ts";
const open = (P, id) => P.call(BK, "openBoard", { id }).then((r) => r.ok ?? r);
const save = (P, b, items, extra) => P.call(BK, "saveBoard", { id: b.id, title: b.title, base: b.doc, doc: { ...b.doc, items, ...(extra ? { extra } : {}) } });

// every kind can be made
for (const kind of ["meals","budget","fuel","check","plates","bingo","alpha","cows","chains","guess","county","trivia","journal","bestof","postcards"]) {
  const r = await A.call(BK, "createBoard", { kind });
  check("create " + kind, r.ok?.kind === kind, r);
}
// --- plates, shared check-only: both players spot, can't undo each other's
const plates = (await A.call(BK, "createBoard", { kind: "plates" })).ok;
await A.call(BK, "sendBoardTo", { id: plates.id, thread: A_TO, role: "check" });
let pa = await open(A, plates.id); const meA = pa.me;
await save(A, pa, [{ id: "bi-platetx", text: "Texas", note: "", done: true, by: meA, at: Date.now(), meta: { plate: "TX" } }]);
let pb = await open(B, plates.id); const meB = pb.me;
const r1 = await save(B, pb, [...pb.doc.items.filter((i) => i.id !== "bi-platetx"), { id: "bi-plateok", text: "Oklahoma", note: "", done: true, by: meB, at: Date.now(), meta: { plate: "OK" } }]);
pa = await open(A, plates.id);
check("plates: check-role player adds their own, can't remove another's", !r1.err && pa.doc.items.map((i) => i.meta?.plate).sort().join() === "OK,TX", { r1, items: pa.doc.items });
const forged = await save(B, await open(B, plates.id), [...(await open(B, plates.id)).doc.items, { id: "bi-platefl", text: "Florida", note: "", done: true, by: meA, meta: { plate: "FL" } }]);
pa = await open(A, plates.id);
check("plates: can't add a row as someone else", !pa.doc.items.some((i) => i.meta?.plate === "FL"), pa.doc.items);
const lp = (await A.call(BK, "listBoards")).ok.find((r) => r.id === plates.id);
check("plates: summary", /2/.test(lp?.summary ?? ""), lp);

// --- cows
const cows = (await A.call(BK, "createBoard", { kind: "cows" })).ok;
await A.call(BK, "sendBoardTo", { id: cows.id, thread: A_TO, role: "check" });
let cb = await open(B, cows.id);
await save(B, cb, [{ id: "bi-cw" + (await import("./src/lib/boards.ts").catch(() => null) ? "" : ""), text: "x", note: "", done: false }]).catch(() => {});

// --- guess: B starts a round, both guess, crossing settles, closest wins
const guess = (await A.call(BK, "createBoard", { kind: "guess" })).ok;
await A.call(BK, "sendBoardTo", { id: guess.id, thread: A_TO, role: "check" });
let gb = await open(B, guess.id);
const roundAt = Date.now() - 30 * 60000;
await B.call(BK, "saveBoard", { id: guess.id, title: guess.title, base: gb.doc, doc: { ...gb.doc, extra: { roundAt, from: "TX", result: null, to: null } } });
let ga = await open(A, guess.id);
check("guess: a player (check role) can start a round", ga.doc.extra?.roundAt === roundAt && ga.doc.extra?.from === "TX", ga.doc.extra);
await save(A, ga, [...ga.doc.items, { id: "bi-gsaaaaaa01", text: "60", note: "", done: false, by: meA, at: Date.now(), meta: { round: roundAt, min: 60 } }]);
gb = await open(B, guess.id);
await save(B, gb, [...gb.doc.items, { id: "bi-gsbbbbbb01", text: "25", note: "", done: false, by: meB, at: Date.now(), meta: { round: roundAt, min: 25 } }]);
const games = await A.call(BK, "myGames");
check("myGames lists the open round", games.ok?.guess?.some((g) => g.id === guess.id), games);
const same = await A.call(BK, "settleStateLine", { state: "TX" });
check("guess: still in the same state doesn't settle", !same.ok?.settled?.length, same);
const st = await A.call(BK, "settleStateLine", { state: "OK" });
ga = await open(A, guess.id);
const won = ga.doc.items.find((i) => i.meta?.won);
check("guess: crossing settles, closest guess wins", st.ok?.settled?.length === 1 && ga.doc.extra?.result === 30 && ga.doc.extra?.to === "OK" && won?.by === meB, { st, extra: ga.doc.extra, items: ga.doc.items });

// --- county / trivia scores
const county = (await A.call(BK, "createBoard", { kind: "county" })).ok;
await A.call(BK, "addGameResult", { kind: "county", right: true, q: "Potter County" });
await A.call(BK, "addGameResult", { kind: "county", right: true, q: "Randall County" });
await A.call(BK, "addGameResult", { kind: "county", right: false, q: "Carson County" });
const cy = await open(A, county.id);
const row = cy.doc.items.find((i) => i.by === meA);
check("county: score kept (2/3, best streak 2)", row?.meta?.right === 2 && row?.meta?.asked === 3 && row?.meta?.best === 2 && row?.meta?.streak === 0, cy.doc.items);

// --- budget summary
const budget = (await A.call(BK, "createBoard", { kind: "budget" })).ok;
await save(A, budget, [{ id: "bi-bud00001", text: "Motel", note: "", done: false, amount: 12000, meta: { day: "2026-11-27" } }], { budget: 100000 });
const lb = (await A.call(BK, "listBoards")).ok.find((r) => r.id === budget.id);
check("budget: summary shows what's left", /880/.test(lb?.summary ?? ""), lb);

// --- fuel: mpg from odometer
const fuel = (await A.call(BK, "createBoard", { kind: "fuel" })).ok;
await save(A, fuel, [
  { id: "bi-fuel00001", text: "Fill-up", note: "", done: false, amount: 4000, by: meA, meta: { day: "2026-11-25", gal: 12, odo: 84000 } },
  { id: "bi-fuel00002", text: "Fill-up", note: "", done: false, amount: 3600, by: meA, meta: { day: "2026-11-26", gal: 10, odo: 84300 } },
]);
const fo = await open(A, fuel.id);
check("fuel: miles between fill-ups from the odometer", fo.fuelMiles?.["bi-fuel00002"] === 300, fo.fuelMiles);

// --- UI: categories and each screen
const P = A.page;
await P.evaluate(() => window.scrollTo(0, 0));
const shot = (n) => P.screenshot({ path: `tests/browser/.run/games/${n}.png` });
// open boards screen
const opened = await P.evaluate(async () => { const b = [...document.querySelectorAll("button")].find((x) => /Boards/.test(x.getAttribute("aria-label") ?? x.textContent ?? "")); b?.click(); return !!b; });
await P.waitForTimeout(1500);
if (!(await P.getByRole("dialog", { name: "Boards" }).count())) {
  await P.getByRole("button", { name: /Friends/ }).first().click().catch(() => {});
  await P.waitForTimeout(800);
  await P.getByRole("button", { name: /Boards/ }).first().click().catch(() => {});
  await P.waitForTimeout(1500);
}
const dlg = P.getByRole("dialog", { name: "Boards" });
check("boards screen opens", await dlg.count() > 0, opened);
await shot("01-all");
await dlg.getByRole("button", { name: "Play", exact: true }).click();
await P.waitForTimeout(400); await shot("02-play");
await dlg.getByRole("button", { name: "Car", exact: true }).click();
await P.waitForTimeout(300);
check("Car category includes the fuel log", await dlg.getByText("Start a car board").count() > 0 && await dlg.getByRole("button", { name: /Fuel log/ }).count() > 0);
await dlg.getByRole("button", { name: "All", exact: true }).click();
for (const name of ["License plates", "Road trip bingo", "Alphabet race", "Cow count", "Chain spotting", "State line guess", "Trip budget", "Fuel log", "Trip journal", "Best of the trip", "Pre-trip check"]) {
  await dlg.getByRole("button", { name: new RegExp("^" + name) }).first().click();
  await P.waitForTimeout(1200);
  await shot("b-" + name.replace(/\W+/g, "-"));
  // a move on each
  if (name === "License plates") { await dlg.getByRole("button", { name: /^Texas/ }).click(); await P.waitForTimeout(300); check("plates tile toggles", await dlg.getByRole("button", { name: /^Texas, spotted/ }).count() === 1); }
  if (name === "Road trip bingo") { const cells = dlg.locator(".grid-cols-5 button"); await cells.nth(0).click(); await cells.nth(6).click(); await P.waitForTimeout(300); check("bingo: 25 squares", await cells.count() === 25); }
  if (name === "Alphabet race") { await dlg.getByRole("button", { name: "Found A" }).click(); await P.waitForTimeout(300); check("alpha: moves to B", await dlg.getByRole("button", { name: "Found B" }).count() === 1); }
  if (name === "Cow count") { await dlg.getByRole("button", { name: "+5" }).click(); await dlg.getByRole("button", { name: "+1" }).click(); await P.waitForTimeout(300); check("cows: 6", (await dlg.locator("p.text-6xl").textContent()) === "6"); await dlg.getByRole("button", { name: "Cemetery on my side" }).click(); await P.waitForTimeout(300); check("cows: cemetery wipes", (await dlg.locator("p.text-6xl").textContent()) === "0"); }
  if (name === "Chain spotting") { await dlg.getByRole("button", { name: "Texas", exact: true }).click(); await P.waitForTimeout(400); check("chains: region adds chains", await dlg.getByRole("button", { name: /Whataburger/ }).count() === 1); }
  if (name === "Trip budget") { await dlg.getByPlaceholder("How much for the whole trip?").fill("1500"); await dlg.getByRole("button", { name: "Set" }).click(); await dlg.getByPlaceholder("What was it?").fill("Gas"); await dlg.getByLabel("Amount").fill("45"); await dlg.getByRole("button", { name: "Add", exact: true }).click(); await P.waitForTimeout(400); check("budget: left", await dlg.getByText("$1,455").count() > 0 || await dlg.getByText("$1455").count() > 0, await dlg.locator("p.text-3xl").textContent()); }
  if (name === "Fuel log") { await dlg.getByPlaceholder("12.4").fill("11"); await dlg.getByPlaceholder("41.20").fill("38.50"); await dlg.getByRole("button", { name: /Add fill-up/ }).click(); await P.waitForTimeout(400); check("fuel: fill-up listed", await dlg.getByText(/3\.50\/gal/).count() > 0); }
  if (name === "Trip journal") { await dlg.getByPlaceholder(/How was today/).fill("Saw the Cadillac Ranch. Spray paint everywhere."); await dlg.getByRole("button", { name: "Write it" }).click(); await P.waitForTimeout(400); check("journal: entry", await dlg.getByText(/Cadillac Ranch/).count() > 0); }
  if (name === "Best of the trip") { await dlg.getByRole("button", { name: "Best meal" }).click(); await P.waitForTimeout(300); await dlg.getByPlaceholder("Your pick").fill("Big Texan steak"); await dlg.getByRole("button", { name: "Pick", exact: true }).click(); await P.waitForTimeout(300); await dlg.getByRole("button", { name: "Crown it" }).click(); await P.waitForTimeout(300); check("bestof: crowned", await dlg.getByLabel("The winner").count() === 1); }
  if (name === "Pre-trip check") { check("check: quick add ideas", await dlg.getByRole("button", { name: "Tire pressure" }).count() === 1); }
  await P.waitForTimeout(900);
  await shot("c-" + name.replace(/\W+/g, "-"));
  await P.getByRole("button", { name: /Back/ }).first().click();
  await P.waitForTimeout(900);
}
await shot("03-list");
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
