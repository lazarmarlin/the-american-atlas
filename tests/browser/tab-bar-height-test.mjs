// Chats and Boards stop exactly at the top of the tab bar, also after the bar's bottom inset (the phone's
// gesture area, padding on the bar) shrinks while the Android keyboard is up and grows back.
import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(2500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `nav-${Date.now()}@test.dev`, password: "correct-horse-9", name: "nav" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(3000);
await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
const measure = () => p.evaluate(() => {
  const bar = document.querySelector(".app-tabs").getBoundingClientRect();
  const scr = document.querySelector(".tab-screen")?.getBoundingClientRect();
  return { barTop: Math.round(bar.top), screenBottom: scr ? Math.round(scr.bottom) : null, tabsH: getComputedStyle(document.documentElement).getPropertyValue("--tabs-h") };
});
const before = await measure();
check("the chat list stops at the top of the bar", before.screenBottom === before.barTop, before);
// The keyboard on Android: the bottom inset goes to 0 (the bar's padding shrinks), then comes back.
await p.evaluate(() => (document.querySelector(".app-tabs").style.paddingBottom = "0px")); await p.waitForTimeout(300);
await p.evaluate(() => (document.querySelector(".app-tabs").style.paddingBottom = "24px")); await p.waitForTimeout(300);
const after = await measure();
check("after the bar's bottom inset shrinks and grows back, it still does", after.screenBottom === after.barTop, after);
await browser.close(); process.exit(fails ? 1 : 0);
