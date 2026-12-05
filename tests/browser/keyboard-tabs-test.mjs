// The keyboard over Boards (and Chats): the screen fills what's above the keyboard, over the tab
// bar, with no map showing through between them.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  const openChat = async (name) => {
    await tab("Friends"); await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat };
}
const A = await person("ana");
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "twenty" })).ok;
const fits = async (label) => A.page.evaluate((label) => {
  const d = document.querySelector(`[role=dialog][aria-label="${label}"]`); const r = d.getBoundingClientRect();
  const vv = window.visualViewport;
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), vvTop: Math.round(vv.offsetTop), vvBottom: Math.round(vv.offsetTop + vv.height) };
}, label);
await A.page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Boards" || b.textContent?.trim() === "Boards")?.click()); await A.page.waitForTimeout(2000);
const before = await fits("Boards");
check("Boards stops above the tab bar", before.bottom < 844 - 40, before);
await A.page.getByText(made.title ?? "Twenty questions").first().click().catch(() => {}); await A.page.waitForTimeout(2500);
const box = A.page.locator('[role=dialog][aria-label="Boards"] input:not([type=checkbox]), [role=dialog][aria-label="Boards"] textarea').first();
await box.focus();
await A.page.setViewportSize({ width: 390, height: 480 }); await A.page.waitForTimeout(800);
const up = await fits("Boards");
check("keyboard up: Boards fills exactly the space above it", Math.abs(up.top - up.vvTop) <= 1 && Math.abs(up.bottom - up.vvBottom) <= 1, up);
const nav = await A.page.evaluate(() => { const r = document.querySelector('nav[aria-label="Main"]').getBoundingClientRect(); const el = document.elementFromPoint(195, Math.min(r.top + 10, innerHeight - 5)); return !!el?.closest('[role=dialog][aria-label="Boards"]'); });
check("…covering the tab bar and the map", nav);
await A.page.screenshot({ path: "tests/browser/.run/sc/keyboard-boards.png" });
await box.blur(); await A.page.setViewportSize({ width: 390, height: 844 }); await A.page.waitForTimeout(800);
const down = await fits("Boards");
check("keyboard down: back above the tab bar", down.bottom === before.bottom, { down, before });
check("no page errors", !A.errs.length, A.errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
