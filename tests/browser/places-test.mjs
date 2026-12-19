// Town › Places: the diner, the hardware store and the quarry, with regulars, today's talk and a job a day.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 400))); if (!ok) fails++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Regular" }) }), `rg-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
const story = (fn, data) => page.evaluate(async ([fn, data]) => { const m = await import("/src/lib/story.ts"); try { return { ok: await m[fn]({ data }) }; } catch (e) { return { err: String(e.message ?? e) }; } }, [fn, data]);
const jobs = (fn, data) => page.evaluate(async ([fn, data]) => { const m = await import("/src/lib/town-jobs.ts"); try { return { ok: await m[fn](data ? { data } : undefined) }; } catch (e) { return { err: String(e.message ?? e) }; } }, [fn, data]);
const ch1 = await page.evaluate(async () => { const s = await import("/src/lib/storylines.ts"); const st = s.storyById.get("quarry-lights"); return s.chapterAt(st, st.chapters[0]) + 3 * 3_600_000; });
await story("devStoryClock", { at: ch1 });

await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(700);
await page.getByRole("tab", { name: "Town" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: /Places/ }).click(); await page.waitForTimeout(1500);
for (const n of ["Luann's Diner", "Brandt Hardware", "The old quarry"]) check(`${n} is there`, (await page.getByRole("article", { name: n }).count()) === 1);
check("regulars at the diner", (await page.getByRole("list", { name: "Regulars at Luann's Diner" }).getByRole("button").count()) === 5);
const talk = await page.getByRole("article", { name: "Luann's Diner" }).getByLabel("Overheard").innerText();
check("at the diner they're talking about chapter 1", /this morning's Courier/.test(talk), talk);
await page.screenshot({ path: "tests/browser/.run/sc/town-places.png" });
// Today's diner job, from home: go to a diner.
const diner = page.getByRole("article", { name: "Luann's Diner" });
await diner.getByRole("button", { name: /out$/ }).click(); await page.waitForTimeout(1200);
check("from home: go to a diner, café or bakery", /diner, café or bakery/.test(await diner.innerText()), await diner.innerText());
await diner.scrollIntoViewIfNeeded(); await page.screenshot({ path: "tests/browser/.run/sc/town-diner.png" });

// At a bakery, with what they want: paid, once.
const today = await page.evaluate(async (at) => { const t = await import("/src/lib/town-places.ts"); return Object.fromEntries(t.TOWN_PLACES.map((p) => [p.id, t.jobOf(p, at)])); }, ch1);
const HERE = { lat: 44.5136, lon: -88.0133 };
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HERE.lat, HERE.lon]);
await page.evaluate(async ([tile, lat, lon]) => (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots: [], supplies: [["osm:n990101", "flour", "Corner Bakery", lat + 0.0002, lon]] } }), [tile, HERE.lat, HERE.lon]);
const at = { ...HERE, tile, accuracy: 5 };
check("empty-handed: they want it", new RegExp(`needs ${today.diner.wantsWords}`).test((await jobs("doTownJob", { place: "diner", ...at })).err ?? ""));
await story("devStoryGive", { item: today.diner.wants });
const cash0 = await page.evaluate(async () => (await (await import("/src/lib/bounty.ts")).myWallet()).cash ?? null);
const paid = await jobs("doTownJob", { place: "diner", ...at });
check("the job's done and paid", paid.ok?.pay === today.diner.pay, paid);
const cash1 = await page.evaluate(async () => (await (await import("/src/lib/bounty.ts")).myWallet()).cash ?? null);
check("cash went up by the pay", cash1 - cash0 === today.diner.pay, { cash0, cash1 });
await story("devStoryGive", { item: today.diner.wants });
check("once a day", /today/.test((await jobs("doTownJob", { place: "diner", ...at })).err ?? ""));
// Hardware: not near a hardware store.
await story("devStoryGive", { item: today.hardware.wants });
check("hardware: not at a bakery", /hardware/.test((await jobs("doTownJob", { place: "hardware", ...at })).err ?? ""));
// The quarry: anywhere.
await story("devStoryGive", { item: today.quarry.wants });
const q = await jobs("doTownJob", { place: "quarry" });
check("the quarry's job from anywhere", q.ok?.pay === today.quarry.pay, q);
const mine = await jobs("myTownJobs");
check("today's done list", JSON.stringify(mine.ok?.done?.sort()) === JSON.stringify(["diner", "quarry"]), mine);
await page.getByRole("tab", { name: /People/ }).click(); await page.waitForTimeout(400);
await page.getByRole("tab", { name: /Places/ }).click(); await page.waitForTimeout(1500);
check("the page shows them done", (await page.getByRole("status").filter({ hasText: "Done for today" }).count()) === 2);
// Next day: new jobs.
await story("devStoryClock", { at: ch1 + 86_400_000 });
check("next day: free again", ((await jobs("myTownJobs")).ok?.done ?? ["x"]).length === 0);
await story("devStoryClock", { at: null });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
