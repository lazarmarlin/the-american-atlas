// Your own reaction row: Settings → Chats, kept on the account, used in the hold menu, seen by friends; server checks.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { ctx, page, call, errs };
}
const F = "/src/lib/friends.ts", M = "/src/lib/messages.ts", A = "/src/lib/account-settings.ts";
const L = await person("lazar"), T = await person("taylor");
const code = (await L.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await T.call(F, "acceptFriend", { code });
const toL = { kind: "friend", id: (await T.call(F, "listFriends")).ok[0].id };
const toT = { kind: "friend", id: (await L.call(F, "listFriends")).ok[0].id };
await T.call(M, "sendToThread", { thread: toL, id: `m-${stamp}a`, kind: "text", body: "Look at this bison" });
await T.call(M, "sendToThread", { thread: toL, id: `m-${stamp}b`, kind: "text", body: "Second one" });

// 1. Settings → Chats: the row.
const p = L.page;
await p.goto(BASE + "/?settings=chats"); await p.waitForTimeout(3500);
const row = () => p.getByRole("list", { name: "Your reactions" }).getByRole("button").evaluateAll((bs) => bs.map((b) => b.textContent.replace("×", "").trim()));
check("starts with the usual seven", JSON.stringify(await row()) === JSON.stringify(["👍", "❤️", "😢", "📌", "👋", "🏕️", "🚗"]), await row());
await p.getByRole("button", { name: "Add 🔥" }).click(); await p.waitForTimeout(200);
await p.getByLabel("Add an emoji").fill("🦬"); await p.getByRole("button", { name: "Add", exact: true }).click(); await p.waitForTimeout(200);
await p.getByLabel("Add an emoji").fill("hi"); await p.getByRole("button", { name: "Add", exact: true }).click(); await p.waitForTimeout(200);
check("text that isn't an emoji is refused", (await p.getByText("That's not a single emoji.").count()) === 1);
await p.getByLabel("Add an emoji").fill("❤"); await p.getByRole("button", { name: "Add", exact: true }).click(); await p.waitForTimeout(200);
check("a repeat (❤ without the selector) is refused", (await p.getByText("Already in your row.").count()) === 1);
await p.getByRole("button", { name: "Take out 🚗" }).click(); await p.waitForTimeout(200);
check("added 🔥 and 🦬, took out 🚗", JSON.stringify(await row()) === JSON.stringify(["👍", "❤️", "😢", "📌", "👋", "🏕️", "🔥", "🦬"]), await row());
await p.screenshot({ path: "tests/browser/.run/sc/react-1-settings.png", fullPage: false });
await p.waitForTimeout(1500);
const saved = (await L.call(A, "loadAccountSettings")).ok;
check("kept on your account (for your other devices)", JSON.stringify(saved?.reactions) === JSON.stringify(["👍", "❤️", "😢", "📌", "👋", "🏕️", "🔥", "🦬"]), saved);
const junk = (await L.call(A, "saveAccountSettings", { ...saved, reactions: ["🔥", "nope", "🔥", "<b>"] })).ok;
check("the server tidies a bad row", JSON.stringify(junk?.reactions) === JSON.stringify(["🔥"]), junk);
await L.call(A, "saveAccountSettings", saved);

// 2. Hold a message: your row, react with two.
await p.goto(BASE + "/"); await p.waitForTimeout(3500);
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith("Friends") && b.getAttribute("aria-pressed") !== null)?.click()); await p.waitForTimeout(900);
await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(400);
await p.getByText("taylor", { exact: true }).filter({ visible: true }).first().evaluate((n) => n.click()); await p.waitForTimeout(1800);
if (!(await p.getByRole("dialog", { name: "Chat with taylor" }).count())) { await p.evaluate(() => [...document.querySelectorAll("button")].filter((b) => /^Message taylor/.test(b.getAttribute("aria-label") ?? "")).at(-1)?.click()); await p.waitForTimeout(1500); }
await p.screenshot({ path: "tests/browser/.run/sc/react-dbg.png" });
const hold = async (text) => {
  const el = p.locator(".chat-messages").getByText(text, { exact: true }).last();
  await el.evaluate((n) => { const r = n.getBoundingClientRect(); n.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 3, pointerType: "touch", isPrimary: true, clientX: r.x + 10, clientY: r.y + 5, button: 0, buttons: 1 })); });
  await p.waitForTimeout(650);
  await el.evaluate((n) => n.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 3, pointerType: "touch", isPrimary: true, button: 0 })));
  await p.waitForTimeout(400);
};
await hold("Look at this bison");
const menuGlyphs = await p.locator("[aria-label^='React ']").evaluateAll((bs) => bs.map((b) => b.textContent.trim()));
check("the hold menu shows your row", JSON.stringify(menuGlyphs) === JSON.stringify(["👍", "❤️", "😢", "📌", "👋", "🏕️", "🔥", "🦬"]), menuGlyphs);
await p.screenshot({ path: "tests/browser/.run/sc/react-2-menu.png" });
await p.getByRole("button", { name: "React 🦬" }).click(); await p.waitForTimeout(800);
await hold("Look at this bison");
await p.getByRole("button", { name: "React 👍" }).click(); await p.waitForTimeout(1200);
check("both show under the message", (await p.getByRole("button", { name: "🦬 1" }).count()) === 1 && (await p.getByRole("button", { name: "👍 1" }).count()) === 1);
await p.screenshot({ path: "tests/browser/.run/sc/react-3-message.png" });

// 3. Taylor sees them; built-ins stored by name.
const seen = (await T.call(M, "listThread", { thread: toL })).ok.find((m) => m.body === "Look at this bison")?.reactions;
check("friend sees 🦬 and 👍 (👍 stored as the built-in)", seen?.more?.["🦬"] === 1 && seen?.up === 1, seen);
const heartByGlyph = await T.call(M, "toggleReaction", { thread: toL, id: `m-${stamp}b`, mark: "❤" });
const after = (await T.call(M, "listThread", { thread: toL })).ok.find((m) => m.body === "Second one")?.reactions;
check("reacting with the ❤ emoji counts as the built-in heart", !heartByGlyph.err && after?.heart === 1 && !Object.keys(after?.more ?? {}).length, after);
const bad = await T.call(M, "toggleReaction", { thread: toL, id: `m-${stamp}b`, mark: "<script>" });
const two = await T.call(M, "toggleReaction", { thread: toL, id: `m-${stamp}b`, mark: "🔥🔥" });
check("not an emoji, or two at once: refused", Boolean(bad.err) && Boolean(two.err), [bad, two]);
await T.call(M, "toggleReaction", { thread: toL, id: `m-${stamp}a`, mark: "🦬" });
const both = (await T.call(M, "listThread", { thread: toL })).ok.find((m) => m.body === "Look at this bison")?.reactions;
check("two people, same custom emoji: counted together", both?.more?.["🦬"] === 2, both);
await T.call(M, "toggleReaction", { thread: toL, id: `m-${stamp}a`, mark: "🦬" });
const off = (await T.call(M, "listThread", { thread: toL })).ok.find((m) => m.body === "Look at this bison")?.reactions;
check("tapping again takes yours back", off?.more?.["🦬"] === 1, off);
check("no page errors", !L.errs.length && !T.errs.length, [...L.errs, ...T.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
