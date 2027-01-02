import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { const m = await import(mod); return m[fn](data === undefined ? undefined : { data }); }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ann"), B = await person("bea");
await B.call("/src/lib/friends.ts", "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).code });
const P = A.page; await P.reload(); await P.waitForTimeout(3500);
const nav = P.getByRole("navigation", { name: "Main" });
await nav.getByRole("button", { name: /^Chats/ }).click(); await P.waitForTimeout(1200);
await P.getByRole("dialog", { name: "Messages" }).getByRole("button", { name: /bea/ }).first().click(); await P.waitForTimeout(1200);
check("in bea's chat", (await P.getByRole("dialog", { name: "Chat with bea" }).count()) === 1);
// Leave: back to the list, then the Map tab.
await P.getByRole("button", { name: "Back" }).first().click(); await P.waitForTimeout(500);
await nav.getByRole("button", { name: "Map" }).click(); await P.waitForTimeout(1500);
await nav.getByRole("button", { name: /^Chats/ }).click(); await P.waitForTimeout(2000);
check("Chats again soon after: straight back into bea's chat", (await P.getByRole("dialog", { name: "Chat with bea" }).count()) === 1);
await P.getByRole("button", { name: "Back" }).first().click(); await P.waitForTimeout(500);
check("back from there: the list", (await P.getByRole("dialog", { name: "Messages" }).count()) === 1 && (await P.getByRole("dialog", { name: "Chat with bea" }).count()) === 0);
await nav.getByRole("button", { name: "Boards" }).click(); await P.waitForTimeout(800);
// Six minutes later: the list, not the chat.
await P.evaluate(() => { const real = Date.now; const skew = 6 * 60 * 1000; Date.now = () => real() + skew; });
await nav.getByRole("button", { name: /^Chats/ }).click(); await P.waitForTimeout(2000);
check("much later: Chats opens on the list", (await P.getByRole("dialog", { name: "Chat with bea" }).count()) === 0 && (await P.getByRole("dialog", { name: "Messages" }).count()) === 1);
check("no page errors", !A.errs.length, A.errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
