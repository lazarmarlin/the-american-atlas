// The map's friend row shows only friends whose chat you've pinned.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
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
const tId = (await L.call("/src/lib/friends.ts", "listFriends")).ok.find((f) => /taylor/.test(f.name)).id;
await T.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: (await T.call("/src/lib/friends.ts", "listFriends")).ok[0].id }, id: `m-${stamp}a`, kind: "text", body: "hey" });
const faces = async () => { await L.page.goto(BASE + "/"); await L.page.waitForTimeout(5000); await L.page.getByRole("button", { name: "Skip" }).click().catch(() => {}); await L.page.waitForTimeout(1500); return L.page.evaluate(() => [...document.querySelectorAll("[aria-label='Friends'] button")].map((b) => b.getAttribute("aria-label") ?? "")); };
const before = await faces();
check("nothing pinned: no friend faces (Ghost/Drive/Hunt stay)", !before.some((l) => /^Chat with/.test(l)) && before.some((l) => /Hunt/i.test(l)), before);
const me = await L.page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.id);
await L.page.evaluate(([me, id]) => localStorage.setItem(`atlas.chat-pins.${me}`, JSON.stringify({ pinned: [`friend:${id}`], hidden: {} })), [me, tId]);
const keys = await L.page.evaluate(() => Object.keys(localStorage).filter((k) => /pin/i.test(k)));
const after = await faces();
check("Taylor pinned: only Taylor's face", after.filter((l) => /^Chat with/.test(l)).length === 1 && after.some((l) => /^Chat with taylor/.test(l)), { after, keys });
check("no page errors", !L.errs.length, L.errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close(); process.exit(fails ? 1 : 0);
