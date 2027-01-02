// The photo viewer: react to the photo or reply to it right there. And search on Shared in this chat.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  const email = `${tag}-${stamp}@test.dev`;
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), email);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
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


const thread = { kind: "friend", id: bId };
const [thumb, image] = await A.page.evaluate(() => {
  const make = (w, h, q) => { const k = document.createElement("canvas"); k.width = w; k.height = h; const g = k.getContext("2d"); g.fillStyle = "#c63"; g.fillRect(0, 0, w, h); return k.toDataURL("image/jpeg", q); };
  return [make(160, 120, 0.7), make(800, 600, 0.8)];
});
const now = Date.now() - 3600_000;
const photoId = `m-${stamp}p`;
const rows = [
  { id: `m-${stamp}a`, from: aId, name: "Ben", at: now, kind: "text", body: "pancake place https://example.com/pancakes" },
  { id: `m-${stamp}b`, from: bId, name: "Ana", at: now + 1000, kind: "text", body: "waffles instead? https://example.com/waffles" },
  { id: photoId, from: bId, name: "Ana", at: now + 2000, kind: "photo", body: "", thumb, image },
];
const imp = await A.call("/src/lib/chat-import.ts", "importToThread", { thread, rows });
if (imp.err) console.log("import", imp.err);

await B.openChat("ana"); await B.page.waitForTimeout(3500);
await B.page.locator(`#chat-${photoId}`).getByRole("button", { name: "See the photo" }).click(); await B.page.waitForTimeout(1500);
const viewer = B.page.getByRole("dialog", { name: "Photo" }).last();
const heart = viewer.getByRole("button", { name: /^React / }).first();
await heart.click(); await B.page.waitForTimeout(2000);
check("react from the viewer: lit", (await heart.getAttribute("aria-pressed")) === "true");
const seen = (await A.call("/src/lib/messages.ts", "listThread", { thread })).ok?.find((r) => r.id === photoId);
check("…and the other phone sees the reaction", seen?.reactions && Object.values(seen.reactions.counts ?? seen.reactions).some(Boolean), seen?.reactions);
await viewer.getByRole("button", { name: "Reply", exact: true }).click(); await B.page.waitForTimeout(800);
check("reply: the viewer closes", !(await B.page.getByRole("dialog", { name: "Photo" }).count()));
const focused = await B.page.evaluate(() => document.activeElement?.tagName);
check("…and the box is ready to type", focused === "TEXTAREA" || focused === "INPUT", focused);
await B.page.keyboard.type("great shot");
await B.page.getByRole("button", { name: "Send", exact: true }).click(); await B.page.waitForTimeout(2500);
const sent = (await A.call("/src/lib/messages.ts", "listThread", { thread })).ok?.find((r) => r.body === "great shot");
check("the reply goes out quoting the photo", sent?.reply?.id === photoId, sent?.reply);

// Shared in this chat: search.
await B.page.getByRole("button", { name: "More" }).click(); await B.page.waitForTimeout(400);
await B.page.getByRole("button", { name: /Shared in this chat/ }).click(); await B.page.waitForTimeout(2500);
const shared = B.page.getByRole("dialog", { name: "Shared in this chat" });
await shared.getByRole("button", { name: "Links", exact: true }).click(); await B.page.waitForTimeout(2000);
const before = await shared.getByRole("button", { name: "Show in chat" }).count();
await shared.getByLabel("Search what's shared").fill("pancake"); await B.page.waitForTimeout(2500);
const after = await shared.getByRole("button", { name: "Show in chat" }).count();
check("search: two links, then just the pancake one", before === 2 && after === 1, { before, after });
await shared.getByLabel("Search what's shared").fill("zzz-nothing"); await B.page.waitForTimeout(2500);
check("nothing matching: says so", /Nothing matching/.test(await shared.innerText()));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
