import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Faker" }) }), `hx-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (fn, data) => page.evaluate(async ([fn, data]) => { try { const m = await import("/src/lib/bounty.ts"); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [fn, data]);
// cash: sell a clear legendary-ish photo
await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { filePhoto, sellPhoto } = await import("/src/lib/bounty.ts");
  for (const k of ["bigfoot-bluff-creek", "mothman"]) {
    const sp = await catchCryptid({ data: { lab: true, kind: k, lat, lon, county: "Oneida" } }).catch(() => catchCryptid({ data: { lab: true, kind: "bigfoot", lat, lon, county: "Oneida" } }));
    await filePhoto({ data: { id: sp.id, clear: true } });
    await sellPhoto({ data: { id: sp.id, clear: true, state: "WI", to: k === "mothman" ? "paper" : "bureau", paper: "x" } });
  }
}, [HOME.lat, HOME.lon]);
let w = (await call("myWallet")).ok;
check("starts at 50 credibility (+2 honest sales)", w.cred === 52, w.cred);
let e = await call("createHoax", { kind: "bigfoot" });
check("no costume: no hoax", /costume/.test(e.err ?? ""), e);
const ids = [];
let caught = 0, sold = 0;
for (let i = 0; i < 6; i++) {
  w = (await call("buyItem", { item: "kit:costume" })).ok ?? w;
  const h = (await call("createHoax", { kind: "mothman" })).ok;
  if (!h) { console.log("   (out of cash after", i, ")"); break; }
  await call("filePhoto", { id: h.id, clear: true, clarity: 1.5, framing: 0.9, lens: false });
  ids.push(h.id);
}
check("costume used up each time", !(await call("myWallet")).ok.kit.includes("costume"), "");
const o = (await call("photoOffers", { id: ids[0], clear: true, state: "WI" })).ok;
check("offers never say it's staged", o && !("hoax" in o) && o.bureau.amount > 0, o);
const col = (await call("myCollection")).ok;
check("staged photos in your collection", col.filter((c) => c.staged).length === ids.length, col.length);
for (const id of ids.slice(0, -1)) {
  const r = (await call("sellPhoto", { id, clear: true, state: "WI", to: "bureau" })).ok;
  if (r?.caught) caught++; else if (r) sold++;
}
console.log(`    Bureau: ${sold} sold, ${caught} caught (1 in 4 expected)`);
w = (await call("myWallet")).ok;
check("credibility: -15 per catch, no bonus for hoax sales", w.cred === Math.max(0, 52 - 15 * caught), [w.cred, caught]);
// Grading the last one: graders catch 3 in 5; force-check outcome label
const last = ids.at(-1);
await call("sendForGrading", { id: last, clear: true, express: true });
await call("devFinishGrading", { id: last });
const card = (await call("photoCard", { id: last, clear: true })).ok;
console.log("    graded:", card.label);
const o2 = (await call("photoOffers", { id: last, clear: true, state: "WI" })).ok;
check("graded as HOAX → exposed, unsellable; else a normal grade", card.grade === 0 ? /HOAX/.test(card.label) && /hoax/i.test(o2.notForSale ?? "") : card.grade >= 1, [card, o2?.notForSale]);

// ---- Staged but not photographed yet: it waits for its picture (the costume's spent on it).
await call("devCash", { cash: 2000 });
w = (await call("buyItem", { item: "kit:costume" })).ok ?? w;
const waiting = (await call("createHoax", { kind: "bigfoot" })).ok;
check("staged with no picture yet: it's waiting", (await call("pendingHoaxes")).ok?.some((h) => h.id === waiting?.id), await call("pendingHoaxes"));
w = (await call("buyItem", { item: "kit:costume" })).ok ?? w;
const ruinedR = await call("createHoax", { kind: "mothman" });
const ruined = ruinedR.ok;
if (!ruined) console.log("   createHoax:", ruinedR.err);
const ruinR = await call("ruinHoax", ruined?.id);
if (ruinR.err) console.log("   ruinHoax:", ruinR.err);
check("…one that got away in front of the camera: gone", !(await call("pendingHoaxes")).ok?.some((h) => h.id === ruined?.id));
await call("filePhoto", { id: waiting.id, clear: false });
check("…pictured: not waiting any more", !(await call("pendingHoaxes")).ok?.some((h) => h.id === waiting.id));

// ---- Gone public: Critter argues about it
const listed = (await call("listPhoto", { id: waiting.id, clear: false, price: 30, image: await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 64; c.height = 48; c.getContext("2d").fillRect(0, 0, 64, 48); return c.toDataURL("image/jpeg"); }), thumb: await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 32; c.height = 24; c.getContext("2d").fillRect(0, 0, 32, 24); return c.toDataURL("image/jpeg"); }) })).ok;
check("a hoax listed on Squatchslist", /^ml-/.test(listed?.id ?? ""), listed);
const buzz = (await call("myHoaxBuzz")).ok ?? [];
check("out in the world: the listed one (squatchslist), and the ones the Bureau bought without catching", buzz.some((b) => b.id === waiting.id && b.where === "squatchslist") && buzz.filter((b) => b.where === "bureau").length === Math.min(sold, 4), buzz.map((b) => `${b.where} ${b.caught ? "caught" : ""}`));
check("caught at the counter: never went out, no argument", buzz.every((b) => !b.caught), buzz);
const talk = await page.evaluate(async ([b]) => {
  const { hoaxDebate, DEBATE_MIN } = await import("/src/lib/critter.ts");
  const posts = hoaxDebate([b], b.at + DEBATE_MIN * 60_000 + 60_000, "Pickles");
  const soon = hoaxDebate([b], b.at + 3 * 60_000);
  const caught = hoaxDebate([{ ...b, caught: b.at + 60 * 60_000 }], b.at + 3 * 3_600_000);
  return {
    n: posts.length,
    texts: posts.map((p) => p.text),
    real: posts.filter((p) => p.debate === "real").length,
    fake: posts.filter((p) => p.debate === "fake").length,
    who: [...new Set(posts.map((p) => p.who.handle))],
    soon: soon.map((p) => p.text),
    caught: caught.map((p) => p.text),
    caughtLast: caught.sort((a, b) => a.at - b.at).slice(-3).map((p) => p.text),
  };
}, [buzz.find((b) => b.id === waiting.id)]);
check(`Critter argues for hours (${talk.n} posts)`, talk.n >= 15, talk.n);
check("…it starts with where it turned up (Squatchslist)", /Squatchslist/.test(talk.texts[0] ?? "") || talk.texts.some((t) => /Squatchslist/.test(t)), talk.texts.slice(0, 2));
// (A blurry one, this: the skeptics are louder about those.)
check("…both sides, plenty of each", talk.real >= 4 && talk.fake >= 5, [talk.real, talk.fake]);
check("…a poll that changes as it goes", talk.texts.filter((t) => /^POLL: Is the Bigfoot photo real\? Real \d+%/.test(t)).length === 3, talk.texts.filter((t) => /POLL/.test(t)));
check("…the parrot gets a word in", talk.texts.some((t) => /SQUAWK/.test(t)));
check("…no line twice", new Set(talk.texts).size === talk.texts.length, talk.texts.filter((t, i) => talk.texts.indexOf(t) !== i));
check("…lots of voices, townsfolk among them", talk.who.length >= 6 && talk.who.some((h) => ["OldManRiverOtis", "TrailCamTerry", "RangerBev_Ret", "DrHalvorsenBCZ"].includes(h)), talk.who);
check("…it builds over time (one post in the first minutes)", talk.soon.length === 1, talk.soon);
check("caught: the argument stops and it's 'called it'", talk.caughtLast.some((t) => /CALLED IT|staged|Hoax confirmed/i.test(t)) && talk.caught.length < talk.n, talk.caughtLast);

// ---- On screen: Stage it opens the camera (it used to vanish with the costume, taking the camera with it)
w = (await call("buyItem", { item: "kit:costume" })).ok ?? w;
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1500);
await page.evaluate(async () => (await import("/src/lib/hunt-wallet.ts")).loadWallet()); await page.waitForTimeout(300);
await page.evaluate(async () => (await import("/src/components/hunt-money.tsx")).openMoney("jobs", "hoaxes")); await page.waitForTimeout(1500);
await page.getByText("Hoax workshop").first().scrollIntoViewIfNeeded();
await page.getByRole("button", { name: /^What to fake/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option").first().click(); await page.waitForTimeout(300);
await page.getByRole("button", { name: "Stage it" }).click();
await page.getByRole("dialog", { name: "Cryptid camera" }).waitFor({ timeout: 15000 }).catch(() => {});
check("Stage it: the camera opens", (await page.getByRole("dialog", { name: "Cryptid camera" }).count()) === 1);
await page.screenshot({ path: "tests/browser/.run/sc/hoax-camera.png" });
await page.getByRole("dialog", { name: "Cryptid camera" }).getByRole("button", { name: "Put the camera away" }).click(); await page.waitForTimeout(1500);
const workshop = await page.getByText("Hoax workshop").first().locator("..").innerText().catch(() => "");
check("closed before a picture: still staged, with Take the picture", (await page.getByRole("button", { name: "Take the picture" }).count()) >= 1, workshop);
await page.screenshot({ path: "tests/browser/.run/sc/hoax-waiting.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
