// Strange Days: the odds, anniversaries, the Leonids week, today's oddity on the hunt card, the clipping, the scrapbook, badges.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const stamp = Date.now().toString(36);
async function person(n) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "odd" }) }), `odd${n}-${stamp}@test.dev`);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) } } }, [mod, fn, data]);
  return { ctx, page, errs, call };
}
const S = "/src/lib/strange.ts";
const first = await person(0);
const today = await first.page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });

// 1. The odds (pure pick, many made-up people).
const odds = await first.page.evaluate(async () => {
  const s = await import("/src/lib/strange.ts");
  const none = new Set();
  const rate = (day) => { let n = 0; const ids = {}; for (let i = 0; i < 4000; i++) { const e = s.strangePick(`u${i}`, day, none); if (e) { n++; ids[e.id] = (ids[e.id] ?? 0) + 1; } } return { rate: n / 4000, ids }; };
  const ordinary = rate("2026-02-10");
  const martians = rate("2026-10-30");
  const leonids = rate("2026-11-17");
  const notLeonids = rate("2026-12-05");
  const april = rate("2026-04-14");
  // Uncollected ones come up more often.
  let had = 0, fresh = 0; const got = new Set(["a-giant-in-the-dirt"]);
  for (let i = 0; i < 6000; i++) { const e = s.strangePick(`v${i}`, "2026-02-10", got); if (e?.id === "a-giant-in-the-dirt") had++; else if (e?.id === "a-second-giant") fresh++; }
  return { ordinary, martians, leonids, notLeonids, april, had, fresh, same: s.strangePick("u7", "2026-10-30", none)?.id === s.strangePick("u7", "2026-10-30", none)?.id };
});
check("ordinary day: about one in six", odds.ordinary.rate > 0.13 && odds.ordinary.rate < 0.2, odds.ordinary.rate);
check("ordinary day: never the Leonids", !odds.ordinary.ids["the-night-the-stars-fell"], odds.ordinary.ids);
check("October 30: the Martian landing is likely", (odds.martians.ids["something-just-landed"] ?? 0) / 4000 > 0.65, odds.martians);
check("Leonid week (Nov 17): the stars fall for most", (odds.leonids.ids["the-night-the-stars-fell"] ?? 0) / 4000 > 0.65, odds.leonids);
check("December: no Leonids", !odds.notLeonids.ids["the-night-the-stars-fell"], odds.notLeonids.ids);
check("April: the windshield pits come up more", (odds.april.ids["pits-in-the-glass"] ?? 0) > (odds.ordinary.ids["pits-in-the-glass"] ?? 0) * 1.8, [odds.april.ids["pits-in-the-glass"], odds.ordinary.ids["pits-in-the-glass"]]);
check("ones you have come up less than ones you don't", odds.fresh > odds.had * 2.5, [odds.fresh, odds.had]);
check("same person, same day: same pick", odds.same);

// 2. Find someone with something strange today (about one in six).
let p = first, state = (await first.call(S, "strangeToday", { day: today })).ok;
for (let i = 1; i < 30 && !(state?.today && !state.today.night); i++) {
  await p.ctx.close();
  p = await person(i);
  state = (await p.call(S, "strangeToday", { day: today })).ok;
}
check("someone has a strange day today", Boolean(state?.today), state);
const id = state.today.id;
const wrong = await p.call(S, "collectStrange", { day: today, id: id === "fish-on-dry-ground" ? "meat-from-a-clear-sky" : "fish-on-dry-ground" });
check("can't keep a clipping that isn't today's", Boolean(wrong.err), wrong);
const badDay = await p.call(S, "strangeToday", { day: "2020-01-01" });
check("a far-off date is refused", Boolean(badDay.err), badDay);

// 3. On the hunt card.
await p.page.goto(BASE + "/"); await p.page.waitForTimeout(3500);
await p.page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await p.page.getByRole("button", { name: "Cryptid Hunt" }).click(); await p.page.waitForTimeout(2500);
const event = await p.page.evaluate(async (id) => (await import("/src/lib/strange-days.ts")).STRANGE_DAYS.find((e) => e.id === id), id);
check("hunt card says something strange, with what you see", (await p.page.getByText("Something strange…").count()) === 1 && (await p.page.getByText(event.see).count()) === 1);
const drifting = await p.page.evaluate((g) => [...document.querySelectorAll("span")].filter((s) => s.style.animation?.includes("strange-fall") && s.textContent === g).length, event.glyph);
check("its glyph drifts across the screen", drifting > 5, drifting);
await p.page.screenshot({ path: "tests/browser/.run/sc/strange-1-card.png" });
await p.page.getByRole("button", { name: "Take a look" }).click(); await p.page.waitForTimeout(1200);
const clip = p.page.getByRole("dialog", { name: `Clipping: ${event.title}` });
check("the clipping opens: masthead, headline, place and date, the story", (await clip.count()) === 1 && /The Field Gazette/i.test(await clip.innerText()) && (await clip.innerText()).includes(event.place) && (await clip.innerText()).includes(event.card.slice(0, 40)));
await p.page.screenshot({ path: "tests/browser/.run/sc/strange-2-clipping.png" });
await clip.getByRole("button", { name: "Into the scrapbook" }).click(); await p.page.waitForTimeout(500);
check("seen for today: the notice is gone", (await p.page.getByText("Something strange…").count()) === 0);
const again = (await p.call(S, "collectStrange", { day: today, id })).ok;
check("keeping it twice the same day counts once", again?.clippings.find((c) => c.id === id)?.count === 1 && again.done, again);

// 4. Scrapbook in the field guide.
await p.page.getByRole("button", { name: "Field guide" }).click(); await p.page.waitForTimeout(800);
const guide = p.page.getByRole("dialog", { name: "Field guide" });
check("field guide: Clippings · 1 of 12", /Clippings · 1 of 12/i.test(await guide.innerText()));
await guide.getByRole("button", { name: event.title }).scrollIntoViewIfNeeded();
await p.page.screenshot({ path: "tests/browser/.run/sc/strange-3-scrapbook.png" });
await guide.getByRole("button", { name: event.title }).click(); await p.page.waitForTimeout(500);
check("tap it to read it again", (await p.page.getByRole("dialog", { name: `Clipping: ${event.title}` }).count()) === 1);

// 5. Badge.
const badges = (await p.call("/src/lib/badges.ts", "listBadgeProgress")).ok ?? [];
check("Strange days badge earned; Stop the presses at 1 of 12", badges.some((b) => b.id === "strange:first" && b.earned) && badges.some((b) => b.id === "strange:all" && b.have === 1 && b.total === 12), badges.filter((b) => b.id.startsWith("strange")));
check("no page errors", !p.errs.length, p.errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS", id);
await browser.close();
