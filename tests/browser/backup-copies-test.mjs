// The same Signal chat from several backups: only the newest copy stays on the phone.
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
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const p = A.page;
const result = await p.evaluate(async () => {
  const { kvStore } = await import("/src/lib/idb-kv.ts");
  const store = kvStore("atlas-history");
  const imp = (id, at, chats, photos) => ({ id, name: "SignalBackups", source: "signal", at, photos, chats });
  const chat = (id, title, last, count) => ({ id, title, group: false, count, last });
  const put = async (importId, chatId, items) => store.put(`chat:${importId}:${chatId}`, items);
  const item = (at, photos = []) => ({ at, mine: false, from: "Tayla", text: `m${at}`, photos });
  // Three backups of the same chat (ids renumbered each time), the middle one also holding Mom.
  await put("a", "7", [item(100, ["ph:a:1"])]);
  await put("b", "3", [item(100), item(200, ["ph:b:1"])]);
  await put("b", "4", [item(150, ["ph:b:2"])]);
  await put("c", "9", [item(100), item(200), item(300, ["ph:c:1"])]);
  for (const k of ["ph:a:1", "ph:b:1", "ph:b:2", "ph:c:1"]) await store.put(k, new Blob(["x"], { type: "image/jpeg" }));
  await store.put("index", [
    imp("c", 3000, [chat("9", "Tayla", 300, 3)], 1),
    imp("b", 2000, [chat("3", "Tayla", 200, 2), chat("4", "Mom", 150, 1)], 2),
    imp("a", 1000, [chat("7", "Tayla", 100, 1)], 1),
  ]);
  const { listImports } = await import("/src/lib/chat-backup.ts");
  const list = await listImports();
  const has = async (k) => (await store.get(k)) != null;
  return {
    list: list.map((x) => `${x.id}:${x.chats.map((c) => c.title).join("+")}`),
    keys: Object.fromEntries(await Promise.all(["chat:a:7", "chat:b:3", "chat:b:4", "chat:c:9", "ph:a:1", "ph:b:1", "ph:b:2", "ph:c:1"].map(async (k) => [k, await has(k)]))),
    again: (await listImports()).length,
  };
});
check("one Tayla left: the newest backup's", result.list.join(",") === "c:Tayla,b:Mom", result.list);
check("the older Taylas are gone with their photos", !result.keys["chat:a:7"] && !result.keys["ph:a:1"] && !result.keys["chat:b:3"] && !result.keys["ph:b:1"], result.keys);
check("Mom (only in the middle backup) stays, photos and all", result.keys["chat:b:4"] && result.keys["ph:b:2"] && result.keys["chat:c:9"] && result.keys["ph:c:1"], result.keys);
check("and it stays tidied", result.again === 2, result.again);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
if (fails) process.exitCode = 1; else console.log("ALL PASS");
