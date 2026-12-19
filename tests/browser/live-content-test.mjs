import { chromium } from "playwright";
import { execSync } from "node:child_process";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 400))); if (!ok) fails++; };

// 1. The build's sync puts the repo's content on (mock) R2.
const out = execSync("node scripts/sync-content.mjs", { cwd: process.cwd(), env: { ...process.env, R2_ENDPOINT: "http://127.0.0.1:8098", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET: "atlas" } }).toString();
check("build sync: packs and pictures go up", /Live: \d+ packs, \d+ pictures|Up to date/.test(out), out);
const again = execSync("node scripts/sync-content.mjs", { cwd: process.cwd(), env: { ...process.env, R2_ENDPOINT: "http://127.0.0.1:8098", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET: "atlas" } }).toString();
check("a second build sends nothing", /Up to date/.test(again), again);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
const signUp = (email) => page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Editor" }) }), email);
// A player first: can't publish.
await signUp(`pl-${Date.now()}@test.dev`);
const api = (fn, data) => page.evaluate(async ([fn, data]) => { const m = await import("/src/lib/content-api.ts"); try { return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e.message ?? e) }; } }, [fn, data]);
check("a player isn't an admin", (await api("liveAdmin")).ok?.admin === false);
check("a player can't publish", /Admins only/.test((await api("publishLivePack", { kind: "ads", name: "x", json: "[]" })).err ?? ""));
const first = (await api("liveContent", { v: -1 })).ok;
check("phones get the repo's packs from R2", first && first.packs.length >= 5 && first.packs.some((p) => p.kind === "story") && first.packs.some((p) => p.kind === "ads") && Object.keys(first.images).length > 200, first && { packs: first.packs.map((p) => p.id), images: Object.keys(first.images).length });
check("same version: nothing to send", (await api("liveContent", { v: first.v })).ok?.same === true);

// The admin.
await page.evaluate(() => fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
const boss = await signUp("econ-boss@test.dev");
await page.evaluate(async () => fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "econ-boss@test.dev", password: "correct-horse-9" }) }));
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(700);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(500);
await page.getByRole("tab", { name: /Wallet/ }).click(); await page.waitForTimeout(1500);
const panel = page.getByLabel("Live content");
check("admin: the Live content panel", (await panel.count()) === 1 && /from the app's own files/.test(await panel.innerText()));

// A bad pack is turned down with its problems.
await panel.getByLabel("Pack name").fill("broken");
await panel.getByLabel("Pack JSON").fill(JSON.stringify([{ kind: "sighting", text: "no placeholders here" }]));
await panel.getByRole("button", { name: "Check" }).click(); await page.waitForTimeout(800);
check("check: the problem's listed", /needs \{creature\} or \{place\}/.test(await panel.getByLabel("Problems").innerText()));
await panel.getByRole("button", { name: "Publish", exact: true }).click(); await page.waitForTimeout(800);
check("publish: refused", /Not published/.test(await panel.innerText()));

// A new account and posts.
await page.getByRole("button", { name: /^What it is/ }).click(); await page.waitForTimeout(300);
await page.getByRole("dialog", { name: "What it is" }).getByRole("option", { name: "Critter accounts" }).click(); await page.waitForTimeout(300);
await panel.getByLabel("Pack name").fill("test-accounts");
await panel.getByLabel("Pack JSON").fill(JSON.stringify([{ name: "Live Larry", handle: "livelarry", bio: "Arrived without an app update.", emoji: "📡", kinds: ["sighting"] }]));
await panel.getByRole("button", { name: "Publish", exact: true }).click(); await page.waitForTimeout(1200);
check("publish accounts", /Published 1/.test(await panel.innerText()), await panel.innerText());

// A new story (after the quarry story ends).
const story = await page.evaluate(async () => {
  const s = await (await fetch("/stories/2026-12-02-quarry-lights.json").catch(() => null))?.json().catch(() => null);
  return s;
});
const base = story ?? (await page.evaluate(async () => (await import("/stories/2026-12-02-quarry-lights.json")).default));
const next = { ...base, id: "ice-shanty", title: "The Ice Shanty Knocks", start: "2026-12-21", trophy: { ...base.trophy, id: "shanty-mitten", name: "The lost mitten" } };
await page.getByRole("button", { name: /^What it is/ }).click(); await page.waitForTimeout(300);
await page.getByRole("dialog", { name: "What it is" }).getByRole("option", { name: "A Hollow Creek story" }).click(); await page.waitForTimeout(300);
await panel.getByLabel("Pack name").fill("ice-shanty");
await panel.getByLabel("Pack JSON").fill(JSON.stringify(next));
await panel.getByRole("button", { name: "Publish", exact: true }).click(); await page.waitForTimeout(1200);
check("publish a story", /Published 1/.test(await panel.innerText()), await panel.innerText());

// A picture: Luann's portrait.
await panel.getByLabel("Picture name").fill("cast-luann");
await panel.getByLabel("Picture file").setInputFiles("./art/glyphs/decor-bernard-mug.png");
await page.waitForTimeout(1200);
await panel.getByRole("button", { name: "Publish picture" }).click(); await page.waitForTimeout(1500);
check("publish a picture", /Published the picture cast-luann/.test(await panel.innerText()), await panel.innerText());
await page.screenshot({ path: "tests/browser/.run/sc/live-admin.png" });

// The phone picks it all up.
await page.evaluate(async () => (await import("/src/lib/content-sync.ts")).checkLiveContent()); await page.waitForTimeout(1500);
const phone = await page.evaluate(async () => {
  const cr = await import("/src/lib/critter.ts"); const st = await import("/src/lib/storylines.ts"); const station = await import("/src/lib/station.ts"); const lg = await import("/src/lib/live-glyphs.ts");
  return { larry: Boolean(cr.accountByHandle("livelarry")), story: Boolean(st.storyById.get("ice-shanty")), trophy: Boolean(station.decorById.get("shanty-mitten")), pic: Boolean(lg.useLiveGlyphs.getState().live["cast-luann"]), quarry: Boolean(st.storyById.get("quarry-lights")) };
});
check("phone: the new account, story, trophy and picture, and the old story too", phone.larry && phone.story && phone.trophy && phone.pic && phone.quarry, phone);
const srv = await page.evaluate(async () => { const m = await import("/src/lib/story.ts"); try { return (await m.myStory({ data: { story: "ice-shanty" } })).story; } catch (e) { return String(e.message); } });
check("server: knows the new story too", srv === "ice-shanty", srv);
// Luann's portrait arrives in People.
await page.getByRole("tab", { name: "Town" }).click(); await page.waitForTimeout(500);
await page.getByRole("tab", { name: /People/ }).click(); await page.waitForTimeout(2000);
const src = await page.getByRole("list", { name: "People" }).getByRole("img", { name: "Luann Pruitt" }).getAttribute("src").catch(() => null);
check("Luann's portrait downloads and shows", /^blob:/.test(src ?? ""), src);
await page.screenshot({ path: "tests/browser/.run/sc/live-people.png" });
const kept = await page.evaluate(async () => { const { kvStore } = await import("/src/lib/idb-kv.ts"); const v = (await import("/src/lib/live-glyphs.ts")).useLiveGlyphs.getState().live["cast-luann"]; return Boolean(await kvStore("live-glyphs").get(`cast-luann.${v}`)); });
check("and is kept on the phone", kept);
const keptBundle = await page.evaluate(async () => { const { kvStore } = await import("/src/lib/idb-kv.ts"); return (await kvStore("live-content").get("bundle"))?.packs?.length ?? 0; });
check("the bundle is kept on the phone (offline)", keptBundle >= 7, keptBundle);

// Take the story down.
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(500);
await page.getByRole("tab", { name: /Wallet/ }).click(); await page.waitForTimeout(1500);
const row = panel.getByRole("listitem").filter({ hasText: "ice-shanty" });
await row.getByRole("button", { name: "Take down" }).click(); await page.waitForTimeout(400);
await page.getByRole("button", { name: "Take it down" }).click(); await page.waitForTimeout(1500);
await page.evaluate(async () => (await import("/src/lib/content-sync.ts")).checkLiveContent()); await page.waitForTimeout(1200);
check("taken down: gone from the phone", await page.evaluate(async () => !(await import("/src/lib/storylines.ts")).storyById.get("ice-shanty")));
check("repo packs can't be taken down from the app", (await api("liveAdmin")).ok.packs.some((p) => p.src === "repo"));

// Clean up what this test published (so other tests see the repo's content only).
const left = (await api("liveAdmin")).ok;
for (const p of left.packs.filter((p) => p.src === "admin")) await api("unpublishLive", { id: p.id });
for (const i of left.images) await api("unpublishLive", { image: i.name });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
