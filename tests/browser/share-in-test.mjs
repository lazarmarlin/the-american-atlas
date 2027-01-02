// Shared from Android's share menu: a YouTube link, then two photos with a caption. The app asks
// which chat, and they arrive there (the link as a message, the photos as one album).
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
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const thread = async () => (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok;

// A YouTube video, shared the way YouTube does it (the title as the subject, the link as the text).
await A.page.evaluate(() => window.__shareIn({ subject: "Watch \"Route 66 in 4K\" on YouTube", text: "https://youtu.be/dQw4w9WgXcQ?si=abc" }));
await A.page.waitForTimeout(1200);
check("the app asks which chat", await A.page.getByText("Send to a chat").count() > 0);
await A.page.getByRole("button", { name: /^ben/ }).first().click();
await A.page.getByRole("button", { name: "Send", exact: true }).click(); await A.page.waitForTimeout(2500);
let rows = await thread();
check("Ben gets the title and the link", rows.at(-1)?.kind === "text" && rows.at(-1).body.includes("Route 66 in 4K") && rows.at(-1).body.includes("https://youtu.be/dQw4w9WgXcQ"), rows.at(-1));

// An Instagram link: just the link.
await A.page.evaluate(() => window.__shareIn({ text: "https://www.instagram.com/p/C0ffee123/" }));
await A.page.waitForTimeout(1200);
await A.page.getByRole("button", { name: /^ben/ }).first().click();
await A.page.getByRole("button", { name: "Send", exact: true }).click(); await A.page.waitForTimeout(2500);
rows = await thread();
check("the Instagram link, as is", rows.at(-1)?.body === "https://www.instagram.com/p/C0ffee123/", rows.at(-1)?.body);

// Two photos with words.
const pics = await A.page.evaluate(() => ["#c63", "#36c"].map((c) => { const k = document.createElement("canvas"); k.width = 1200; k.height = 900; const g = k.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, 1200, 900); return k.toDataURL("image/png"); }));
await A.page.evaluate((images) => window.__shareIn({ text: "from the trip", images }), pics);
await A.page.waitForTimeout(1200);
check("photos: says how many", await A.page.getByText("Send 2 photos").count() > 0);
await A.page.getByRole("button", { name: /^ben/ }).first().click();
await A.page.getByRole("button", { name: "Send", exact: true }).click(); await A.page.waitForTimeout(4000);
rows = await thread();
const photos = rows.filter((r) => r.kind === "photo");
check("two photos, one album, the words on the first", photos.length === 2 && photos[0].album && photos[0].album === photos[1].album && photos.some((p) => p.body === "from the trip"), photos.map((p) => ({ album: p.album, body: p.body })));
// A file (a PDF from another app): through the chat's uploads, its name kept.
const pdfUrl = await A.page.evaluate(() => URL.createObjectURL(new Blob(["%PDF-1.4\n" + "route notes ".repeat(500)], { type: "application/pdf" })));
const logs = []; A.page.on("console", (m) => m.type() === "error" && logs.push(m.text().slice(0, 200)));
await A.page.evaluate((url) => window.__shareIn({ files: [{ url, name: "route-66-notes.pdf", type: "application/pdf", size: 6009 }] }), pdfUrl);
await A.page.waitForTimeout(1200);
check("a file: says so", await A.page.getByText("Send the file").count() > 0);
await A.page.getByRole("button", { name: /^ben/ }).first().click();
await A.page.getByRole("button", { name: "Send", exact: true }).click();
let file;
for (let i = 0; i < 20 && !file; i++) { await A.page.waitForTimeout(1000); file = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId }, media: true })).ok?.find((r) => r.kind === "file"); }
check("the file goes to the chat, with its name", file?.media?.name === "route-66-notes.pdf", { file, kinds: (await thread()).slice(-3).map((r) => r.kind + ":" + r.body?.slice(0, 30)), up: await A.page.evaluate(async () => (await import("/src/lib/chat-media.ts")).useUploads.getState().list.map((u) => ({ phase: u.phase, error: u.error }))), logs, screen: (await A.page.locator("body").innerText()).slice(-400) });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
