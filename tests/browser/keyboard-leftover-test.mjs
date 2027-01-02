// Simulates an Android keyboard: a word being composed when Send is tapped, then put back after the box is emptied.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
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
  return { page, call, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page;
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("ben", { exact: true }).first().click(); await p.waitForTimeout(2500);
const box = p.getByPlaceholder("Message");
await box.click();
// Type the message; the last word is "composed" like a phone keyboard does.
await box.fill("the last word stays");
await p.evaluate(() => { const t = document.querySelector('textarea[placeholder="Message"]'); t.dispatchEvent(new CompositionEvent("compositionstart", { data: "" })); });
// A keyboard that keeps its word puts it back once the box is emptied (on blur it would commit instead).
await p.evaluate(() => {
  const t = document.querySelector('textarea[placeholder="Message"]');
  let restored = false;
  const obs = setInterval(() => {
    if (!restored && t.value === "") {
      restored = true;
      clearInterval(obs);
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      set.call(t, "stays");
      t.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, 5);
});
await box.press("Enter");
await p.waitForTimeout(800);
check("the sent message's last word isn't left in the box", (await box.inputValue()) === "", await box.inputValue());
check("the message went", (await p.getByText("the last word stays").count()) > 0);
// Typing the same word yourself right after, letter by letter, is kept.
await box.fill(""); await box.pressSequentially("hi there"); await box.press("Enter"); await p.waitForTimeout(200);
await box.pressSequentially("there"); await p.waitForTimeout(300);
check("typing the same word yourself is kept", (await box.inputValue()) === "there", await box.inputValue());
check("no page errors", !A.errs.length, A.errs);
await browser.close();
process.exit(fails ? 1 : 0);
