// Chat text colors and your own themes: pick a text color for your bubbles (and theirs); the reply box
// above the message box is solid in the color of the message it's about; save the colors as a theme
// (kept with your account) and use it in another chat; shared colors carry the text color too.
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
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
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
  const back = () => page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet());
  return { page, call, errs, openChat, back };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}b1`, kind: "text", body: "Lollll" });
await A.openChat("ben");
const settings = async () => { await A.page.getByRole("button", { name: "More" }).click(); await A.page.waitForTimeout(400); await A.page.getByRole("button", { name: "Chat settings" }).click(); await A.page.waitForTimeout(800); };
await settings();
const sheet = A.page.getByRole("dialog", { name: "Chat settings" });
await sheet.getByRole("button", { name: "#3a2748" }).first().click(); // my bubbles: purple
await sheet.getByRole("group", { name: "Yours text color" }).getByRole("button", { name: "Text #ffe8a3" }).click();
await sheet.getByRole("group", { name: "ben's text color" }).getByRole("button", { name: "Text #bfe3ff" }).click();
await sheet.getByRole("switch", { name: /Same colors on their phone/ }).click(); await A.page.waitForTimeout(800);
// Save as a theme.
await sheet.getByRole("button", { name: "Save these colors" }).click();
await sheet.getByLabel("Theme name").fill("Night drive");
await sheet.getByRole("button", { name: "Save", exact: true }).click(); await A.page.waitForTimeout(1200);
check("the theme is saved", (await sheet.getByTestId("my-themes").innerText()).includes("Night drive"));
const mine = (await A.call("/src/lib/chat-theme.ts", "myThemes")).ok;
check("kept with the account (on the server)", mine?.length === 1 && mine[0].mineText === "#ffe8a3" && mine[0].theirText === "#bfe3ff" && mine[0].mine === "#3a2748", mine);
await A.page.screenshot({ path: "tests/browser/.run/sc/text-theme-settings.png" });
await A.back(); await A.page.waitForTimeout(600);
// The bubbles.
const colors = await A.page.evaluate(() => [...document.querySelectorAll(".chat-messages [style]")].map((el) => getComputedStyle(el).color).filter(Boolean));
check("Ben's bubble text is light blue on Ana's phone", colors.includes("rgb(191, 227, 255)"), colors);
// Reply: solid box in the color of Ben's message.
const bubble = A.page.getByText("Lollll").first();
const box = await bubble.boundingBox();
await A.page.mouse.move(box.x + 10, box.y + 5); await A.page.mouse.down(); await A.page.mouse.move(box.x + 90, box.y + 5, { steps: 8 }); await A.page.mouse.up(); await A.page.waitForTimeout(600);
let reply = await A.page.getByTestId("reply-box").evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color })).catch(() => null);
if (!reply) {
  await A.page.evaluate(() => { const el = [...document.querySelectorAll(".chat-messages *")].find((e) => e.textContent === "Lollll"); el?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })); }); await A.page.waitForTimeout(500);
  await A.page.getByRole("button", { name: "Reply", exact: true }).click().catch(() => {}); await A.page.waitForTimeout(500);
  reply = await A.page.getByTestId("reply-box").evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color })).catch(() => null);
}
check("the reply box isn't see-through", reply && reply.bg !== "rgba(0, 0, 0, 0)" && !/, 0\)$/.test(reply.bg), reply);
check("…and has Ben's text color", reply?.color === "rgb(191, 227, 255)", reply);
await A.page.screenshot({ path: "tests/browser/.run/sc/text-theme-reply.png" });
// Ben gets the shared colors, text included (swapped: Ana's are his "theirs").
const shared = (await B.call("/src/lib/chat-theme.ts", "loadTheme", { thread: { kind: "friend", id: aId } })).ok;
check("shared colors carry the text colors", shared?.mineText === "#ffe8a3" && shared?.theirText === "#bfe3ff", shared);
// The theme in another chat (a trip chat).
await A.call("/src/lib/chat-groups.ts", "createGroup", { name: "Road trip", members: [bId] });
const fromOther = (await A.call("/src/lib/chat-theme.ts", "myThemes")).ok;
check("the theme is there for any chat", fromOther?.some((t) => t.name === "Night drive"));
const del = await A.call("/src/lib/chat-theme.ts", "deleteMyTheme", { id: mine[0].id });
check("delete a theme", !del.err && (await A.call("/src/lib/chat-theme.ts", "myThemes")).ok.length === 0);
const strange = await B.call("/src/lib/chat-theme.ts", "saveMyTheme", { name: "", mine: "#zzz" });
check("a theme needs a name", /name/.test(strange.err ?? ""), strange);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
