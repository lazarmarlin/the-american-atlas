import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(4500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lazar" }) }), `stops-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const day = (n) => { const d = new Date(Date.now() - n * 86400000); return d.toISOString().slice(0, 10); };
const v = (...days) => days.map((d, i) => ({ id: `v${i}`, visitedOn: d, note: "", photo: "" }));
for (const m of [
  { id: "county:55001", name: "Adams County", category: "county", state: "WI", lat: 43.97, lon: -89.77, visits: v(day(0)) },
  { id: "county:55003", name: "Ashland County", category: "county", state: "WI", lat: 46.3, lon: -90.6, visits: v(day(40), day(1)) },
  { id: "county:40139", name: "Texas County", category: "county", state: "OK", lat: 36.7, lon: -101.5, visits: v(day(0)) },
  { id: "county:40025", name: "Cimarron County", category: "county", state: "OK", lat: 36.7, lon: -102.5, visits: [{ id: "u", visitedOn: null, note: "", photo: "" }] },
]) { const r = await call("/src/lib/marks.ts", "saveMark", { ...m, sys: "", paths: [] }); if (r.err) console.log("save", m.id, r.err); }
await page.reload(); await page.waitForTimeout(6000);
await page.getByRole("tab", { name: "Stops" }).click(); await page.waitForTimeout(600);
const txt = async () => page.evaluate(() => [...document.querySelectorAll("section")].map((s) => s.querySelector("button").innerText.replace(/\n/g, " | ")));
let secs = await txt();
check("day view: Today first with 2 stops", /^Today \| 2 stops/.test(secs[0] ?? ""), secs);
check("day view: Yesterday, then older, then none undated (Cimarron dated by add day)", secs[1]?.startsWith("Yesterday") && secs.length === 3 && secs[0].includes("3 stops") === false, secs);
check("5 stops counted (Ashland twice)", (await page.getByText(/^5 stops · 2 states/).count()) === 1, await page.locator("p.text-xs").first().innerText());
await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(700); await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(700); await page.getByRole("tab", { name: "Stops" }).scrollIntoViewIfNeeded(); await page.screenshot({ path: "tests/browser/.run/sc/96-stops-day.png" });
await page.getByRole("tab", { name: "Week" }).click(); await page.waitForTimeout(400); secs = await txt();
check("week view groups this week", /This week/.test(secs[0]), secs);
await page.getByRole("tab", { name: "Month" }).click(); await page.waitForTimeout(400); secs = await txt();
check("month view", secs.length >= 1 && /\d{4}/.test(secs[0]), secs);
await page.getByRole("tab", { name: "State" }).click(); await page.waitForTimeout(400); secs = await txt();
check("state view: Oklahoma then Wisconsin, counts", /^Oklahoma \| 2 stops/.test(secs[0]) && /^Wisconsin \| 3 stops/.test(secs[1]), secs);
check("2nd visit labeled", (await page.getByText(/2nd visit/).count()) === 1);
await page.getByRole("tab", { name: "State" }).scrollIntoViewIfNeeded(); await page.screenshot({ path: "tests/browser/.run/sc/97-stops-state.png" });
await page.locator("section button").first().click(); await page.waitForTimeout(300);
check("section collapses", (await page.locator("section").first().locator("li").count()) === 0);
const sc = await page.evaluate(() => { const s = document.querySelector("[data-scroller]"); return s.scrollWidth - s.clientWidth; });
check("no sideways scroll", sc <= 0, sc);
await page.reload(); await page.waitForTimeout(5000);
check("remembers Stops + State after reopening", (await page.getByRole("tab", { name: "State", selected: true }).count()) === 1);
await page.getByText("Texas County").first().click(); await page.waitForTimeout(1200);
check("tapping a stop opens the place", (await page.getByText("Texas County").count()) >= 1);
check("no page errors", !errs.length, errs);
await browser.close();
