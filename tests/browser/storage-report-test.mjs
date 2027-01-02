// Settings › Storage (admins only): the database's size and biggest tables, and the files on R2 by kind,
// each against the free plan's room. Someone who isn't an admin sees nothing and gets nothing.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => {
    const body = JSON.stringify({ email, password: "correct-horse-9", name: email.split("@")[0] });
    const up = await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body });
    if (!up.ok) await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body });
  }, email);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const P = await person(`player-${stamp}@test.dev`);
check("not an admin: the report says nothing", JSON.stringify((await P.call("/src/lib/storage-report.ts", "storageReport")).ok) === JSON.stringify({ admin: false }));
await P.page.goto(BASE + "/?settings=menu"); await P.page.waitForTimeout(3000);
check("…and Settings shows no Storage", (await P.page.getByLabel("Storage", { exact: true }).count()) === 0);

const A = await person("econ-boss@test.dev");
// Something on R2: a photo in a chat (its preview and the picture).
const code = (await P.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await A.call("/src/lib/friends.ts", "acceptFriend", { code });
const friend = (await A.call("/src/lib/friends.ts", "listFriends")).ok.find((f) => f.name?.startsWith("player")) ?? (await A.call("/src/lib/friends.ts", "listFriends")).ok[0];
const jpeg = await A.page.evaluate(() => { const k = document.createElement("canvas"); k.width = 400; k.height = 300; const g = k.getContext("2d"); g.fillStyle = "#c63"; g.fillRect(0, 0, 400, 300); return k.toDataURL("image/jpeg", 0.9); });
await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: friend.id }, id: `m-${stamp}p1`, kind: "photo", body: "", thumb: jpeg, image: jpeg });
const r = (await A.call("/src/lib/storage-report.ts", "storageReport")).ok;
check("admin: the database's size", r?.admin && r.db.bytes > 1_000_000, r?.db?.bytes);
check("…its biggest tables", r?.db?.tables?.length >= 5 && r.db.tables.every((t) => t.name && t.bytes > 0), r?.db?.tables?.slice(0, 3));
check("…how many messages", r?.db?.messages >= 1, r?.db?.messages);
check("R2: files counted, by kind, with sizes", r?.files?.on && r.files.count >= 2 && r.files.bytes > 0 && r.files.kinds.some((k) => k.kind === "chat" && k.bytes > 1000) && r.files.kinds.some((k) => k.kind === "thumb"), r?.files);
await A.page.goto(BASE + "/?settings=menu"); await A.page.waitForTimeout(5000);
const box = A.page.getByLabel("Storage", { exact: true });
const text = await box.innerText().catch(() => "");
check("Settings shows it: database against 1 GB, files against 10 GB", /Database \(Neon\)/.test(text) && /of the free plan's 1 GB/.test(text) && /R2's free 10 GB/.test(text) && /Chat photos/.test(text), text);
await box.screenshot({ path: "tests/browser/.run/sc/storage.png" });
check("no page errors", !A.errs.length && !P.errs.length, [...A.errs, ...P.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
