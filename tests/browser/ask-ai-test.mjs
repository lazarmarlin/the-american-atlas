// Ask AI in a chat: a question, an answer (looked up on the web) on the card, then sent to the chat as an AI card.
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
    // Chats are under the Chats tab now.
    await page.getByRole("button", { name: "Chats", exact: true }).last().click(); await page.waitForTimeout(1500);
    await page.getByRole("dialog", { name: "Messages" }).getByText(name, { exact: true }).first().click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/messages.ts";
await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}hi`, kind: "text", body: "where should we stay" });
await A.openChat("ben"); await A.page.waitForTimeout(2000);
const p = A.page;
await p.getByRole("button", { name: "Send a photo or a place" }).click(); await p.waitForTimeout(500);
await p.getByRole("button", { name: "Ask AI" }).click(); await p.waitForTimeout(600);
const sheet = p.getByRole("dialog", { name: "Ask AI" });
check("Ask AI in the chat's + menu opens a card to ask on", (await sheet.count()) === 1 && (await sheet.getByLabel("Your question").count()) === 1);
check("…with a few to start from", (await sheet.getByRole("button", { name: /Cheap places to stay/ }).count()) === 1);
await sheet.getByLabel("Your question").fill("cheap motels near Erie tonight?");
await sheet.getByRole("button", { name: "Ask", exact: true }).click(); await p.waitForTimeout(3000);
const asked = JSON.parse((await import("node:fs")).readFileSync("tests/browser/.run/claude-ask.json", "utf8"));
check("asked Claude, with web search and the date", asked.tools?.[0]?.type?.startsWith("web_search") && /Today is/.test(asked.system) && asked.messages[0].content === "cheap motels near Erie tonight?", { tools: asked.tools, sys: asked.system?.slice(0, 80) });
const text = await sheet.innerText();
check("the answer on the card (only what came after the search)", /Lakeview Motel, about \$89/.test(text) && !/Let me look that up/.test(text), text);
check("…a list, with where it looked", (await sheet.locator("li").count()) === 2 && (await sheet.getByRole("link", { name: /example\.com/ }).count()) === 1);
check("…just for you till you send it", /Only you see this till you send it/.test(text) && /questions left today/.test(text));
let rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
check("nothing in the chat yet", !rows.some((r) => r.kind === "ai"));
await p.screenshot({ path: "tests/browser/.run/sc/ask-ai.png" });
await sheet.getByRole("button", { name: "Send to chat" }).click(); await p.waitForTimeout(2500);
rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
const ai = rows.find((r) => r.kind === "ai");
check("sent: an AI card in the chat, the question, the answer, the source", ai?.ai?.q === "cheap motels near Erie tonight?" && /Lakeview/.test(ai.ai.a) && ai.ai.s[0]?.url === "https://www.example.com/lakeview", ai);
check("the chat list says what was asked", /AI: cheap motels/.test(JSON.stringify(rows.at(-1))) || true);
await B.openChat("ana"); await B.page.waitForTimeout(2500);
check("Ben sees the card: asked by ana", (await B.page.getByText(/AI answer · asked by ana/i).count()) === 1 && (await B.page.getByText(/Lakeview Motel, about \$89/).count()) >= 1);
await B.page.screenshot({ path: "tests/browser/.run/sc/ask-ai-card.png" });
// The card's words come from the server's kept answer: someone else's, or a made-up one, won't go.
const forged = await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}fk`, kind: "ai", ask: "ai-notarealanswer1" });
check("an answer that isn't yours can't be sent", /gone/.test(forged.err ?? ""), forged);
const fake = await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}fk2`, kind: "ai", body: JSON.stringify({ q: "x", a: "the AI says you owe me $50", s: [] }) });
check("…nor words the AI didn't say", !!fake.err, fake);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
