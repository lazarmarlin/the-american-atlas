// Link previews: a link in a chat gets a card with the page's picture, title and site (a small page on
// this machine stands in for Instagram). Not for a link the server mustn't fetch, and not kept for
// encrypted chats.
import { chromium } from "playwright";
import http from "node:http";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
// The stand-in site: a post page with Open Graph tags, and its picture.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==", "base64");
let hits = 0;
const site = http.createServer((req, res) => {
  hits++;
  if (req.url.startsWith("/pic.png")) { res.writeHead(200, { "content-type": "image/png" }); return res.end(png); }
  if (req.url.startsWith("/moved")) { res.writeHead(302, { location: "/p/C0ffee123/" }); return res.end(); }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(`<html><head><meta property="og:site_name" content="Instagram"><meta property="og:title" content="Ana on Instagram: &quot;Route 66 sunset&quot;"><meta property="og:image" content="/pic.png"></head><body>hi</body></html>`);
}).listen(8094, "127.0.0.1");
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
const P = "/src/lib/link-preview.ts";
const got = (await A.call(P, "linkPreview", { url: "http://127.0.0.1:8094/moved" })).ok;
check("the preview: title, site, picture (after a redirect)", got?.title === 'Ana on Instagram: "Route 66 sunset"' && got.site === "Instagram" && got.image?.startsWith("data:image/png;base64,"), got && { ...got, image: got.image?.slice(0, 30) });
const before = hits;
await A.call(P, "linkPreview", { url: "http://127.0.0.1:8094/moved" });
check("asked again: kept, not fetched again", hits === before, { before, hits });
const secret = (await A.call(P, "linkPreview", { url: "http://127.0.0.1:8094/p/secret", keep: false })).ok;
const again = hits;
await A.call(P, "linkPreview", { url: "http://127.0.0.1:8094/p/secret", keep: false });
check("an encrypted chat's link: not kept (fetched each time)", secret?.title && hits > again);
check("not a link: refused", Boolean((await A.call(P, "linkPreview", { url: "javascript:alert(1)" })).err));
check("a private address the server can reach: nothing", (await A.call(P, "linkPreview", { url: "http://169.254.169.254/latest/meta-data/" })).ok === null);

// In the chat: a card under the message.
await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}l1`, kind: "text", body: "look at this http://127.0.0.1:8094/p/C0ffee123/" });
await B.openChat("ana"); await B.page.waitForTimeout(4000);
const card = B.page.getByRole("link", { name: 'Open Ana on Instagram: "Route 66 sunset"' });
check("Ben sees a card with the title and picture", (await card.count()) === 1 && (await card.locator("img").count()) === 1);
check("…and its site", /Instagram/.test(await card.innerText().catch(() => "")));
await B.page.locator(".chat-messages").screenshot({ path: "tests/browser/.run/sc/link-preview.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close(); site.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
