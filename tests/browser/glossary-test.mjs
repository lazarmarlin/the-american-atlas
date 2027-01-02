// Your glossary: hold a message, "Add to glossary", pick the words, say who/what/where; then wherever
// they come up in chats they're marked by kind, and tapping one shows your note.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const F = "/src/lib/friends.ts", M = "/src/lib/messages.ts";
const A = await person("ann"), B = await person("bea");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call(F, "acceptFriend", { code });
const aId = (await B.call(F, "listFriends")).ok[0].id;
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}a`, kind: "text", body: "Saw Aunt Ruth up at Mount Davis today, the view was gnarly" });
const P = A.page;
await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await P.waitForTimeout(1500);
await P.getByRole("button", { name: /bea/ }).first().click(); await P.waitForTimeout(3000);
// Hold the message on "Ruth".
const at = await P.evaluate((id) => {
  const el = document.querySelector(`[data-bubble="${id}"] p`); const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) { const i = n.textContent.indexOf("Ruth"); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 3); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; } }
  return null;
}, `m-${stamp}a`);
await P.mouse.move(at.x, at.y); await P.mouse.down(); await P.waitForTimeout(700); await P.mouse.up(); await P.waitForTimeout(500);
check("holding a message offers Add to glossary", (await P.getByRole("button", { name: "Add to glossary" }).count()) >= 1);
await P.getByRole("button", { name: "Add to glossary" }).click(); await P.waitForTimeout(600);
const ed = P.getByTestId("gloss-editor");
check("the held word starts picked", (await ed.locator("input").inputValue()) === "Ruth", await ed.locator("input").inputValue());
await ed.getByRole("button", { name: "Aunt", exact: true }).click(); await P.waitForTimeout(200);
check("tapping the word before takes both", (await ed.locator("input").inputValue()) === "Aunt Ruth", await ed.locator("input").inputValue());
check("a capitalized name starts as a person", (await ed.getByRole("radio", { name: "Person" }).getAttribute("aria-checked")) === "true");
await ed.locator("textarea").fill("Mom's older sister; lives in Meyersdale");
await P.screenshot({ path: "/tmp/mdt/gloss-editor.png" });
await ed.getByRole("button", { name: "Add to glossary" }).click(); await P.waitForTimeout(1200);
const marked = () => P.evaluate((id) => [...document.querySelectorAll(`[data-bubble="${id}"] [data-gloss]`)].map((b) => `${b.textContent}|${b.getAttribute("data-gloss")}`), `m-${stamp}a`);
check("the name is marked in the message as a person", (await marked()).includes("Aunt Ruth|person"), await marked());
// A place, from the glossary list.
await P.getByRole("button", { name: "More" }).click(); await P.waitForTimeout(500);
await P.getByRole("button", { name: "Your glossary", exact: true }).click(); await P.waitForTimeout(500);
check("the list shows it", (await P.getByTestId("gloss-list").getByText("Aunt Ruth").count()) === 1);
await P.getByRole("button", { name: "Add a word or name" }).click(); await P.waitForTimeout(400);
await P.getByTestId("gloss-editor").locator("input").fill("Mount Davis");
await P.getByTestId("gloss-editor").getByRole("radio", { name: "Place" }).click();
await P.getByTestId("gloss-editor").locator("textarea").fill("Highest point in Pennsylvania, near the observation tower");
await P.getByTestId("gloss-editor").getByRole("button", { name: "Add to glossary" }).click(); await P.waitForTimeout(1000);
await P.keyboard.press("Escape").catch(() => {});
await P.getByRole("button", { name: "Close" }).click().catch(() => {}); await P.waitForTimeout(500);
check("the place is marked too", (await marked()).includes("Mount Davis|place"), await marked());
await P.screenshot({ path: "/tmp/mdt/gloss-marked.png" });
// Tap it: your note.
await P.locator(`[data-bubble="m-${stamp}a"] [data-gloss="person"]`).click(); await P.waitForTimeout(500);
const bubble = P.getByRole("dialog", { name: /Aunt Ruth, from your glossary/ });
check("tapping it shows your note", (await bubble.count()) === 1 && /Meyersdale/.test(await bubble.textContent()));
await P.screenshot({ path: "/tmp/mdt/gloss-bubble.png" });
// It comes up in a new message too, in any case.
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}b`, kind: "text", body: "aunt ruth says hi" });
await P.waitForTimeout(6000);
const second = await P.evaluate((id) => [...document.querySelectorAll(`[data-bubble="${id}"] [data-gloss]`)].map((b) => b.textContent), `m-${stamp}b`);
check("a new message with the name is marked", second.includes("aunt ruth"), second);
// Kept on the server: another load has it.
const list = await A.call("/src/lib/glossary.ts", "listGlossary");
check("saved to your account", list.ok?.length === 2 && list.ok.some((g) => g.term === "Mount Davis" && g.kind === "place"), list);
// Bea doesn't see Ann's.
check("only you see yours", (await B.call("/src/lib/glossary.ts", "listGlossary")).ok?.length === 0);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
