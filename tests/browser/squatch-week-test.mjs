// Squatchslist's weekly batch: the AI's pack through the rules, Grok's pictures cut out, live on R2, listed that week.
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 600))); if (!ok) fails++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(2500);
await page.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `econ-boss@test.dev`, password: "correct-horse-9", name: "Boss" }) }));
await page.evaluate(async () => fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `econ-boss@test.dev`, password: "correct-horse-9" }) }));
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const S = "/src/lib/squatch-desk.ts";
try { fs.unlinkSync("tests/browser/.run/xai-calls.log"); } catch {}
// A week far ahead, so it's never been made.
const day0 = await page.evaluate(async () => (await import("/src/lib/squatch.ts")).sqDay());
const futureDay = day0 + 7 * (20 + Math.floor(Math.random() * 500));
const at = futureDay * 86_400_000 + 5 * 3_600_000 + 15 * 3_600_000;
const week = await page.evaluate(async (d) => (await import("/src/lib/squatch-shops.ts")).sqWeek(d), futureDay);
const made = await call(S, "devSquatchWeek", { at });
check("the week's batch is made", made.ok?.state === "done" && made.ok.week === week, made);
check("what broke the rules was dropped (1 seller, 2 furniture, 1 pet, 3 recipes)", /1 seller, 2 furniture, 1 pets, 3 recipes/.test(made.ok?.note ?? ""), made.ok?.note);
check("Grok drew the furniture and the seller (after the pack went up)", /Pictures to draw: 3/.test(made.ok?.note ?? "") && /Drawn 3\./.test(made.ok?.note ?? ""), made.ok?.note);
const prompts = fs.readFileSync("tests/browser/.run/xai-calls.log", "utf8").trim().split("\n").map((l) => JSON.parse(l));
check("in the house style, with the AI's description", prompts.length === 3 && prompts.every((p) => /naturalist engraving/.test(p.prompt) && p.model === "grok-imagine-image-2.0") && prompts.some((p) => /moose antlers/.test(p.prompt)), prompts.map((p) => p.prompt.slice(0, 80)));
const again = await call(S, "devSquatchWeek", { at });
check("asked again: made once (done again only if forced, and it's forced in dev)", again.ok, again);
// Live: the server's copy has the new seller and things.
const live = await page.evaluate(async (week) => { const r = await (await import("/src/lib/content-api.ts")).liveContent({ data: { v: -1 } }); return r.same ? null : { packs: r.packs.filter((p) => p.kind === "squatch").map((p) => p.id), images: Object.keys(r.images).filter((n) => new RegExp(`w${week}-|unclerays${week}`).test(n)) }; }, week);
check("a live pack and its pictures", live && live.packs.includes(`auto/squatch/week-${week}`) && live.images.length === 3, live);
// The picture: cut out (clear corners), 224 px.
const pic = await page.evaluate(async (week) => {
  const { liveImageLinks } = await import("/src/lib/content-api.ts");
  const r = await liveImageLinks({ data: { names: [Object.keys((await (await import("/src/lib/content-api.ts")).liveContent({ data: { v: -1 } })).images).find((n) => new RegExp(`w${week}-moose`).test(n))] } });
  const u = Object.values(r)[0].url;
  const blob = await (await fetch(u)).blob();
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height); const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
  const corner = x.getImageData(2, 2, 1, 1).data[3]; const mid = x.getImageData(bmp.width / 2, bmp.height / 2, 1, 1).data[3];
  return { w: bmp.width, h: bmp.height, corner, mid };
}, week);
check("the furniture is cut out of its paper, 224 px", pic.w === 224 && pic.corner === 0 && pic.mid === 255, pic);
// That week, the new things are listed (and the new seller's).
await call(S, "devSquatchClock", { at });
const fur = await call(S, "sqBoard", { section: "furniture" });
// This week's (an earlier run's weeks are live too, and their things come round in turn).
const lamp = fur.ok?.posts?.find((p) => /Moose antler/.test(p.title) && p.who === `UncleRays${week}`);
check("this week's furniture is up, from the new seller", lamp && lamp.who === `UncleRays${week}`, fur.ok?.posts?.map((p) => `${p.title} (${p.who})`));
const pets = await call(S, "sqBoard", { section: "pets" });
check("and this week's pet", pets.ok?.posts?.some((p) => /Waffles/.test(p.title)), pets.ok?.posts?.map((p) => p.title));
const rec = await call(S, "sqBoard", { section: "recipes" });
check("and this week's recipes", ["Porch Light", "Sad Desk", "Maybe Meatballs"].every((f) => rec.ok?.posts?.some((p) => p.title.includes(f))), rec.ok?.posts?.map((p) => p.title));
// On the screen: the lamp's listing shows Grok's picture, small in the list and big in the post.
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(2500);
{ const g = page.getByRole("dialog", { name: /Delivery System/ }); if (await g.count()) await g.getByRole("button").last().click(); }
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(600);
await page.getByRole("tab", { name: "Town" }).click(); await page.waitForTimeout(400);
await page.getByRole("tab", { name: /Squatchslist/ }).click(); await page.waitForTimeout(1500);
await page.getByRole("button", { name: /^furniture/ }).click(); await page.waitForTimeout(2500);
const row = page.getByRole("list", { name: "furniture & decor listings" }).getByRole("button", { name: new RegExp(`Moose antler.*${week}`) });
check("the list shows the lamp's picture", (await row.locator("img").count()) === 1, await row.innerHTML().catch(() => "no row"));
await row.click(); await page.waitForTimeout(1500);
await page.screenshot({ path: "tests/browser/.run/sc/squatch-week-post.png" });
const big = page.getByLabel(/A picture of the/);
check("the post shows it big", (await big.locator("img").count()) === 1 && /hunt-glyphs|blob:|http/.test((await big.locator("img").getAttribute("src")) ?? ""));
// Buy the lamp: into the room.
await call("/src/lib/bounty.ts", "devCash", { cash: 500 });
const b = await call(S, "sqBuy", { id: lamp.id });
await call(S, "devSquatchClock", { at: at + 30 * 3_600_000 });
const got = await call(S, "sqPickUp", {});
const den = await call("/src/lib/pets.ts", "myDen");
check("a weekly piece can be bought and goes in your room", b.ok && den.ok?.owned?.some((id) => /moose-lamp/.test(id)), { b: b.err, got: got.ok?.note ?? got.err, owned: den.ok?.owned });
await call(S, "devSquatchClock", { at: null });
// Admin status.
const st = await call(S, "sqWeekStatus");
check("admin sees the week", st.ok?.weeks?.some((w) => w.week === week && w.state === "done") && st.ok.grok && st.ok.ai, st);
// Grok refusing: the week stays up, the reason is kept for the admin, and it's tried again later.
const bad = await call(S, "devSquatchArt", { week, jobs: [{ name: "decor-test-fail", cut: true, prompt: "GROK-FAIL-TEST a lamp" }, { name: "decor-test-ok", cut: true, prompt: "a fine lamp" }] });
check("one drawn, the refused one kept for later", bad.ok?.drawn === 1 && bad.ok.left === 1 && /Grok said 400/.test(bad.ok.text), bad);
const st2 = (await call(S, "sqWeekStatus")).ok.weeks.find((w) => w.week === week);
check("the admin panel shows what's left and why", st2?.artLeft === 1 && /Grok said 400: .*Model not found/.test(st2.artNote), st2);
// The screen: the new piece's post with its picture.
await call(S, "devSquatchClock", { at });
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(600);
await page.getByRole("tab", { name: "Town" }).click(); await page.waitForTimeout(400);
await page.getByRole("tab", { name: /Squatchslist/ }).click(); await page.waitForTimeout(1500);
await page.getByRole("button", { name: /^furniture/ }).click(); await page.waitForTimeout(1500);
await page.screenshot({ path: "tests/browser/.run/sc/squatch-week-list.png" });
await call(S, "devSquatchClock", { at: null });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
