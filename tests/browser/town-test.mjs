import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 400))); if (!ok) fails++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Sleuth" }) }), `sl-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const story = (fn, data) => page.evaluate(async ([fn, data]) => { const m = await import("/src/lib/story.ts"); try { return { ok: await m[fn]({ data }) }; } catch (e) { return { err: String(e.message ?? e) }; } }, [fn, data]);
const S = { story: "quarry-lights" };
const DAY = 86_400_000;
const start = await page.evaluate(async () => { const s = await import("/src/lib/storylines.ts"); const st = s.storyById.get("quarry-lights"); return { start: s.storyStartAt(st), chapters: st.chapters.map((c) => s.chapterAt(st, c)), clues: s.allClues(st).length, posts: st.chapters.reduce((n, c) => n + c.posts.length, 0) }; });
const atClock = (ch, plusH = 3) => start.chapters[ch] + plusH * 3_600_000;
await story("devStoryClock", { at: null });

// The data hangs together.
const sanity = await page.evaluate(async () => {
  const s = await import("/src/lib/storylines.ts"); const c = await import("/src/lib/cast.ts"); const cr = await import("/src/lib/critter.ts");
  const st = s.storyById.get("quarry-lights"); const bad = [];
  for (const p of c.CAST) { if (!cr.accountByHandle(p.handle)) bad.push("no account " + p.handle); for (const t of p.ties) if (!c.castById.get(t.who)) bad.push("tie " + t.who); }
  for (const ch of st.chapters) for (const k of ch.clues) if (k.how.by === "ask" && !c.castById.get(k.how.who)) bad.push("clue " + k.id);
  const ids = s.allClues(st).map((k) => k.id); if (new Set(ids).size !== ids.length) bad.push("dup clue");
  if (!st.theories.some((t) => t.id === st.answer)) bad.push("answer");
  const all = cr.storyPosts(s.storyStartAt(st) - 1, s.finaleAt(st) + 3 * 86_400_000);
  return { bad, posts: all.length, unknown: all.filter((p) => !p.who).length };
});
check("cast, ties, clues and the answer hang together", !sanity.bad.length, sanity.bad);
check("every story post finds its Critter account", sanity.posts === start.posts, sanity);

// Chapter 1 (the real clock: it's out today).
await story("devStoryClock", { at: atClock(0) });
const open = async () => {
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(700);
  await page.getByRole("tab", { name: "Town" }).click(); await page.waitForTimeout(800);
  await page.getByRole("tab", { name: /Story/ }).click(); await page.waitForTimeout(1200);
};
await open();
check("Town › Story: the story and chapter 1", (await page.getByText("The Lights Over the Quarry").count()) >= 1 && (await page.getByText(/Chapter 1 of 7/).count()) === 1);
check("the clipping", (await page.getByText("QUARRY LIGHTS BAFFLE HOLLOW CREEK").count()) === 1);
const board = page.getByRole("list", { name: "Your clues" });
check("the free clue's found, one to find", /1 of 11/i.test(await page.getByText(/of 11$/i).innerText()) && (await board.getByText("The lights").count()) === 1);
check("later clues are hidden", (await page.getByText(/9 more clues to come/).count()) === 1);
check("theories aren't open yet", (await page.getByText(/Theories open with chapter 6/).count()) === 1);
await page.screenshot({ path: "tests/browser/.run/sc/town-story.png", fullPage: false });
// Asking: Terry's at an outdoor or farm store, and wants jerky (meat).
check("the ask card says where and what", (await page.getByText(/Find Terry at an outdoor, hunting or farm store/).count()) >= 1 && (await page.getByText(/Bring some meat/).count()) >= 1);
await page.getByRole("button", { name: "Ask Terry about it" }).first().click(); await page.waitForTimeout(1200);
check("asking from home: go and find him", (await page.getByText(/Go and find Terry|Terry isn't here/).count()) >= 1);
const HERE = { lat: 44.5136, lon: -88.0133 };
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HERE.lat, HERE.lon]);
const at = { ...HERE, tile, accuracy: 5 };
await page.evaluate(async ([tile]) => (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots: [], supplies: [] } }), [tile]);
check("not near his kind of place: no", /Terry isn't here/.test((await story("findClue", { ...S, clue: "lawnmower", ...at })).err ?? ""));
await page.evaluate(async ([tile, lat, lon]) => (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots: [], supplies: [["osm:n990001", "trail-cam", "Farm & Fleet", lat + 0.0002, lon]] } }), [tile, HERE.lat, HERE.lon]);
check("at the farm store, empty-handed: he wants meat", /wants some meat/.test((await story("findClue", { ...S, clue: "lawnmower", ...at })).err ?? ""));
await story("devStoryGive", { item: "ing:meat" });
const asked = await story("findClue", { ...S, clue: "lawnmower", ...at });
check("at the farm store with jerky: Terry's clue", asked.ok?.clues?.includes("lawnmower"), asked);
const meatLeft = await page.evaluate(async () => (await (await import("/src/lib/hunt.ts")).huntBag()).ingredients.meat ?? 0);
check("he kept the meat", meatLeft === 0, meatLeft);
const early = await story("findClue", { ...S, clue: "permits" });
check("can't ask about what hasn't happened", /hasn't happened/.test(early.err ?? ""), early);

// Chapter 2: ask Pam from People; a catch after dark.
await story("devStoryClock", { at: atClock(1) });
// Somewhere it's midnight right now (by the sun), whatever the time here.
await page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const d = new Date(); const lon = ((((0 - (d.getUTCHours() + d.getUTCMinutes() / 60)) * 15 + 540) % 360) - 180); for (const k of ["mothman", "jersey-devil", "bigfoot"]) { try { await catchCryptid({ data: { lab: true, kind: k, lat: 10, lon, county: "" } }); return; } catch {} } });
await open();
await page.getByRole("tab", { name: /People/ }).click(); await page.waitForTimeout(800);
check("People: the whole cast", (await page.getByRole("list", { name: "People" }).getByRole("button").count()) === (await page.evaluate(async () => (await import("/src/lib/cast.ts")).CAST.length)));
await page.getByRole("button", { name: /Pam Whitlock/ }).click(); await page.waitForTimeout(800);
const pam = page.getByRole("dialog", { name: "Pam Whitlock" });
check("a person's page: bio, history, ties", (await pam.getByText(/processes every permit/).count()) === 1 && (await pam.getByText("Around town").count()) === 1 && (await pam.getByRole("button", { name: /Dr. Eleanor Halvorsen/ }).count()) === 1);
await page.screenshot({ path: "tests/browser/.run/sc/town-person.png" });
check("her page says where to find her", (await pam.getByText(/Finding Pam:/).count()) === 1);
await story("devStoryGive", { item: "ing:flour" });
await story("devStoryClock", { at: start.chapters[1] + 49 * 3_600_000 });
await pam.getByRole("button", { name: "Close" }).click(); await open();
await page.getByRole("tab", { name: /People/ }).click(); await page.waitForTimeout(800);
await page.getByRole("button", { name: /Pam Whitlock/ }).click(); await page.waitForTimeout(800);
check("two days on: word's got around", (await pam.getByText(/Word's got around/).count()) === 1);
await pam.getByRole("button", { name: "Ask Pam about it" }).click(); await page.waitForTimeout(1500);
check("ask Pam on her page, from anywhere, with flour", (await pam.getByText(/starts with a B/).count()) === 1);
await pam.getByRole("button", { name: /Dr. Eleanor Halvorsen/ }).click(); await page.waitForTimeout(600);
check("tap a tie: their page", (await page.getByRole("dialog", { name: "Dr. Eleanor Halvorsen, BCZ" }).count()) === 1);
await page.getByRole("dialog", { name: "Dr. Eleanor Halvorsen, BCZ" }).getByRole("button", { name: "Close" }).click();
const v2 = (await story("myStory", S)).ok;
const freeCheat = await story("findClue", { ...S, clue: "lights" });
check("can't claim a free clue by asking", /on its own/.test(freeCheat.err ?? ""), freeCheat);
check("a catch after dark: the midnight clue", v2.clues.includes("timer") && v2.clues.includes("permits"), v2.clues);

// Theories open at chapter 6; ask the rest; the trail cam clue.
const WANTS = { alibi: "ing:sugar", receipt: "ing:fish", rotorwash: "ing:produce", nodrone: "gear:newspaper", van: "ing:sugar" };
for (const c of ["alibi", "receipt", "rotorwash", "propeller", "nodrone", "van"]) {
  const ch = { alibi: 2, receipt: 2, rotorwash: 3, propeller: 3, nodrone: 4, van: 4 }[c];
  // Two days after its chapter: asked from anywhere, with what they want.
  await story("devStoryClock", { at: Math.min(atClock(ch) + 49 * 3_600_000, start.chapters[6] - 3_600_000) });
  if (WANTS[c]) await story("devStoryGive", { item: WANTS[c] });
  const r = await story("findClue", { ...S, clue: c });
  if (r.err) console.log("   ", c, r.err);
}
await story("devStoryClock", { at: atClock(4) });
check("can't pick a theory before they open", /Not yet/.test((await story("pickTheory", { ...S, theory: "ponzi" })).err ?? ""));
await story("devStoryClock", { at: atClock(5) });
await open();
check("theories open", (await page.getByRole("radiogroup", { name: "Your theory" }).getByRole("radio").count()) === 4);
await page.getByRole("radio", { name: /Dale's at it again/ }).click(); await page.waitForTimeout(900);
await page.getByRole("radio", { name: /Bernard Pines/ }).click(); await page.waitForTimeout(900);
check("pick, then change your mind", (await page.getByRole("radio", { name: /Bernard Pines/ }).getAttribute("aria-checked")) === "true" && (await page.getByRole("radio", { name: /Dale's/ }).getAttribute("aria-checked")) === "false");
check("every clue found", /11 of 11/i.test(await page.getByText(/of 11$/i).innerText()));
await page.getByRole("radiogroup", { name: "Your theory" }).scrollIntoViewIfNeeded();
await page.screenshot({ path: "tests/browser/.run/sc/town-theory.png" });

// The finale: right, collect once.
await story("devStoryClock", { at: atClock(6) });
check("theories close at the finale", /Too late/.test((await story("pickTheory", { ...S, theory: "dale" })).err ?? ""));
const cash0 = await page.evaluate(async () => (await (await import("/src/lib/hunt-wallet.ts")).loadWallet())?.cash ?? 0);
await open();
check("the ending: you were right", (await page.getByText("Case closed. You were right.").count()) === 1 && (await page.getByText("What happened").count()) === 1);
await page.screenshot({ path: "tests/browser/.run/sc/town-ending.png" });
await page.getByRole("button", { name: /Collect: the trophy and \$40/ }).click(); await page.waitForTimeout(1500);
const cash1 = await page.evaluate(async () => (await (await import("/src/lib/hunt-wallet.ts")).loadWallet())?.cash ?? 0);
check("collected $40 (every clue)", cash1 - cash0 === 40, { cash0, cash1 });
const again = (await story("claimStory", S)).ok;
const cash2 = await page.evaluate(async () => (await (await import("/src/lib/hunt-wallet.ts")).loadWallet())?.cash ?? 0);
check("only once", again.paid && cash2 === cash1);
const trophy = await page.evaluate(async () => { const d = await import("/src/lib/pets.ts"); const den = await d.myDen(); return JSON.stringify(den).includes("quarry-drone"); });
check("the drone's in your station", trophy);
check("asking's over after the finale", /over/.test((await story("findClue", { ...S, clue: "lawnmower" })).err ?? ""));

// Critter: the Hollow Creek feed, with the story chip.
await story("devStoryClock", { at: null });
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: /Critter/ }).click(); await page.waitForTimeout(1500);
await page.getByRole("tab", { name: "Hollow Creek" }).click(); await page.waitForTimeout(800);
const crit = await page.getByLabel("Critter").innerText();
check("Critter › Hollow Creek: the story posts, labelled", /Third night of the lights/.test(crit) && /📖 The Lights Over the Quarry/.test(crit), crit.slice(0, 300));
await page.screenshot({ path: "tests/browser/.run/sc/town-critter.png" });

check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
