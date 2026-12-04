import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const HOME = { latitude: 40.4406, longitude: -79.9959, accuracy: 8 };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: HOME });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/nominatim\.openstreetmap\.org\/search/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([{ display_name: "100 Main St, Pittsburgh, PA 15222, United States", lat: "40.4410", lon: "-79.9960" }]) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "hoo" }) }), `hoo-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (fn, data) => page.evaluate(async ([fn, data]) => { try { const m = await import("/src/lib/home.ts"); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [fn, data]);
let r = await call("myHome");
check("no home yet", r.ok && r.ok.at === null && r.ok.moveAt === 0, r);
r = await call("setHome", { lat: 51.5, lon: -0.1, how: "map" });
check("home has to be in the US", /in the US/.test(r.err ?? ""), r);
r = await call("setHome", { lat: 40.44, lon: -79.99, how: "here", accuracy: 400 });
check("too rough a fix for 'I'm home now'", /too rough/.test(r.err ?? ""), r);
// UI: not on the Yours tab any more; in Settings → Atlas
check("no home card on the Yours tab", await page.getByRole("region", { name: "Your home" }).count() === 0);
await page.goto(BASE + "/?settings=atlas"); await page.getByRole("region", { name: "Your home" }).first().waitFor({ timeout: 20000 }).catch(() => {});
const card = page.getByRole("region", { name: "Your home" }).first();
check("home card in Settings → Atlas", await card.count() === 1, await page.evaluate(() => document.body.innerText.slice(0, 300)));
await card.getByRole("button", { name: "I'm home now" }).click(); await page.waitForTimeout(2500);
r = await call("myHome");
check("I'm home now: saved where you are", r.ok?.at && Math.abs(r.ok.at.lat - HOME.latitude) < 1e-4 && r.ok.at.how === "here", r);
await page.screenshot({ path: "tests/browser/.run/sc/home-card.png" });
check("card shows Home, private", /Only you can see it/.test(await card.innerText()) && (await card.innerText()).startsWith("Home"), await card.innerText());
// A fix within the grace minutes is free
r = await call("setHome", { lat: 40.4412, lon: -79.9962, how: "map" });
check("fixing it right away is free", r.ok?.at?.how === "map", r);
// Address search (from the phone)
await card.getByRole("button", { name: "Move it" }).click();
await card.getByRole("button", { name: "An address" }).click();
await card.getByPlaceholder("Street, town, state").fill("100 Main St Pittsburgh");
await card.getByRole("button", { name: "Find" }).click(); await page.waitForTimeout(1200);
await card.getByRole("button", { name: /100 Main St, Pittsburgh/ }).click(); await page.waitForTimeout(1500);
r = await call("myHome");
check("address: saved", r.ok?.at?.how === "address" && Math.abs(r.ok.at.lat - 40.441) < 1e-4, r);
// Age the home past the grace minutes: then it's locked a week
await page.evaluate(async () => { const { devAgeHome } = await import("/src/lib/home.ts"); await devAgeHome({ data: { minutes: 45 } }); });
r = await call("setHome", { lat: 40.45, lon: -79.99, how: "map" });
check("after the grace minutes: once a week", /once a week/.test(r.err ?? ""), r);
r = await call("clearHome");
check("clear: gone, clock kept", r.ok?.at === null && r.ok.moveAt > Date.now(), r);
r = await call("setHome", { lat: 40.45, lon: -79.99, how: "map" });
check("clearing isn't a way around the week", /once a week/.test(r.err ?? ""), r);
// Fresh user: pick on the map flow
await page.evaluate(async () => { const { devAgeHome } = await import("/src/lib/home.ts"); await devAgeHome({ data: { minutes: 60 * 24 * 8 } }); });
await page.goto(BASE + "/?settings=atlas"); await page.getByRole("region", { name: "Your home" }).first().waitFor({ timeout: 20000 }).catch(() => {});
await page.getByRole("region", { name: "Your home" }).first().getByRole("button", { name: "Pick on the map" }).click(); await page.waitForTimeout(1200);
check("pick on the map: crosshair bar", await page.getByRole("dialog", { name: "Pick your home" }).count() === 1);
await page.screenshot({ path: "tests/browser/.run/sc/home-pick.png" });
await page.getByRole("button", { name: "Set home here" }).click(); await page.waitForTimeout(800);
const said = await page.getByRole("dialog", { name: "Pick your home" }).innerText();
check("zoomed out: asks to zoom in", /Zoom in closer/.test(said), said);
await page.getByRole("button", { name: "Cancel" }).click();
// Settings → Atlas
await page.goto(BASE + "/?settings=atlas"); await page.getByText("Your home").first().waitFor({ timeout: 20000 }).catch(() => {});
const st = await page.evaluate(() => document.body.innerText);
check("Settings → Atlas has Your home", /Your home/.test(st) && /friends never see it/.test(st), st.slice(0, 400));
await page.screenshot({ path: "tests/browser/.run/sc/home-settings.png" });
// Friends can't see it: another user reading myHome gets their own (none)
const ctx2 = await browser.newContext(); const p2 = await ctx2.newPage(); await p2.goto(BASE + "/"); await p2.waitForTimeout(2000);
await p2.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "oth" }) }), `oth-${Date.now()}@test.dev`);
const o = await p2.evaluate(async () => (await import("/src/lib/home.ts")).myHome());
check("someone else sees only their own (none)", o.at === null, o);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
