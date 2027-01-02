// Sent from outside the chat into an encrypted one (a link shared from another app, the camera's Send to…): locked like a typed message.
// (Setup as e2e-more-test.) earlier messages get encrypted once it is on (texts, a photo); replies to
// encrypted messages, the chat list and notification previews say what they say; the "Encrypted" note
// can be put away (and brought back); reactions are solid.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag, signUp = true) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  const email = `${tag}-${stamp}@test.dev`;
  await page.evaluate(async ([email, up]) => fetch(up ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), [email, signUp]);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  const openChat = async (name) => {
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await tab("Friends"); await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat, email };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/messages.ts";

const back = (P) => P.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet());

// Both set up; Ana turns it on.
await A.openChat("ben");
await A.page.getByRole("button", { name: "More" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: /^Encryption/ }).click(); await A.page.waitForTimeout(400);
await A.page.getByLabel("Passphrase", { exact: true }).fill("moose lamps at dawn");
await A.page.getByLabel("The same again").fill("moose lamps at dawn");
await A.page.getByRole("button", { name: "Set up and encrypt this chat" }).click(); await A.page.waitForTimeout(4000);
await back(A); await A.page.waitForTimeout(400);
await B.openChat("ana");
await B.page.getByRole("button", { name: "Encryption" }).first().click(); await B.page.waitForTimeout(400);
await B.page.getByLabel("Passphrase", { exact: true }).fill("bens own secret");
await B.page.getByLabel("The same again").fill("bens own secret");
await B.page.getByRole("button", { name: /Set up and join/ }).click(); await B.page.waitForTimeout(6000);
await back(B); await B.page.waitForTimeout(500);


// Wait till Ben's phone has joined (on for both), as the chat would show.
for (let i = 0; i < 20; i++) {
  const on = await B.page.evaluate(async (aId) => (await (await import("/src/lib/e2e-client.ts")).sealWith(aId, true)).on, aId);
  if (on) break;
  await A.page.waitForTimeout(1000);
}
// Ana shares a link from another app into her chat with Ben.
await A.page.evaluate(() => window.__shareIn({ subject: "The Book of Maccabees I 2:2", text: "https://example.org/maccabees" }));
await A.page.waitForTimeout(1200);
await A.page.getByRole("button", { name: /^ben/ }).first().click();
await A.page.getByRole("button", { name: "Send", exact: true }).click(); await A.page.waitForTimeout(3000);
const err = await A.page.getByText(/This chat is encrypted/).count();
check("no 'update the app' refusal", err === 0);
const raw = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
const last = raw.at(-1);
check("it went in locked", last && last.sealed && !String(last.body).includes("maccabees"), last && { body: String(last.body).slice(0, 60), sealed: Boolean(last.sealed) });
const opened = await B.page.evaluate(async ([meId, friendId, rows]) => (await import("/src/lib/e2e-client.ts")).openRows(meId, friendId, rows), [bId, aId, raw]);
check("Ben's phone opens it: the title and the link", /Maccabees/.test(opened.at(-1)?.body ?? "") && /example\.org\/maccabees/.test(opened.at(-1)?.body ?? ""), opened.at(-1)?.body);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
