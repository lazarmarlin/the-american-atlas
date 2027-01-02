import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const L = await person("lazar"), T = await person("taylor"), S = await person("sam");
const code = (await L.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await T.call("/src/lib/friends.ts", "acceptFriend", { code }); await S.call("/src/lib/friends.ts", "acceptFriend", { code: (await L.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const toL = { kind: "friend", id: (await T.call("/src/lib/friends.ts", "listFriends")).ok[0].id };
await T.call("/src/lib/messages.ts", "sendToThread", { thread: toL, id: `m-${stamp}a`, kind: "text", body: "hey" });
console.log("friendFaces:", JSON.stringify((await L.call("/src/lib/chat-pulse.ts", "friendFaces")).ok?.map((f) => f.name) ?? "err"));
await L.page.goto(BASE + "/"); await L.page.waitForTimeout(5000);
await L.page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await L.page.waitForTimeout(2000);
const row = await L.page.evaluate(() => [...(document.querySelector("[aria-label='Friends']")?.querySelectorAll("button") ?? [])].map((b) => b.getAttribute("aria-label") || b.textContent.trim()));
console.log("bottom row:", JSON.stringify(row));
await L.page.screenshot({ path: "tests/browser/.run/sc/faces.png" });
console.log("errors:", JSON.stringify(L.errs));
await browser.close();
