import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const back = () => page.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); return hideCoveringSheet() ? "closed" : "EXIT"; }).then(async (r) => { await page.waitForTimeout(600); return r; });
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, call, back, tab, errs };
}
const A = await person("lazar"), B = await person("taylor");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const tId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const p = A.page;
await A.tab("Friends"); await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(500);
await p.locator(".app-sheet").getByText("taylor", { exact: true }).first().click(); await p.waitForTimeout(1800);
await p.screenshot({ path: "tests/browser/.run/sc/50-friend-page.png" });
const msgBtn = await p.getByRole("button", { name: /^Message taylor/ }).boundingBox();
const rm = p.getByRole("button", { name: /Remove taylor as a friend/ });
const rmBox = await rm.boundingBox().catch(() => null);
check("Remove friend is well away from the message button", !rmBox || rmBox.y - (msgBtn.y + msgBtn.height) > 150, { msgBtn, rmBox });
await p.getByRole("button", { name: /^Message taylor/ }).click(); await p.waitForTimeout(1500);
check("chat opens on its own screen", await p.getByRole("dialog", { name: "Chat with taylor" }).count() === 1);
const input = p.getByPlaceholder("Message");
let ib = await input.boundingBox();
check("message box at the bottom of the screen", ib && ib.y + ib.height <= 780 && ib.y > 600, ib);
await input.click();
// Android's keyboard: the visible area shrinks to the top part of the screen.
await p.setViewportSize({ width: 360, height: 420 }); await p.waitForTimeout(800);
ib = await input.boundingBox();
check("with the keyboard up, the message box is still visible above it", ib && ib.y + ib.height <= 420 && ib.y > 200, ib);
await input.fill("Typing where I can see it");
await p.screenshot({ path: "tests/browser/.run/sc/51-chat-keyboard.png" }); { const box = await p.getByPlaceholder("Message").boundingBox(); console.log("TEXTBOX width", Math.round(box.width), "of 360"); }
await p.getByRole("button", { name: "Send", exact: true }).click(); await p.waitForTimeout(1200);
check("sent", (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id } })).ok.some((m) => m.body === "Typing where I can see it"));
const lastMsg = await p.getByText("Typing where I can see it").boundingBox();
check("the newest message shows above the box", lastMsg && lastMsg.y + lastMsg.height <= ib.y, { lastMsg, ib });
await p.setViewportSize({ width: 360, height: 780 }); await p.waitForTimeout(600);
await p.screenshot({ path: "tests/browser/.run/sc/52-chat-screen.png" });
check("back closes the chat screen, back on the friend page", (await A.back()) === "closed" && !(await p.getByRole("dialog", { name: "Chat with taylor" }).count()) && (await p.getByRole("button", { name: /^Message taylor/ }).count()) === 1);
// New message from taylor: opening her goes straight into the chat
await A.back();
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id }, id: `m-${stamp}zz`, kind: "text", body: "You there?" });
await p.evaluate(async () => { const { useChat } = await import("/src/lib/chat-store.ts"); await useChat.getState().refresh(); }); await p.waitForTimeout(500);
await p.locator(".app-sheet").getByText("taylor", { exact: true }).first().click(); await p.waitForTimeout(2000);
check("something new: opens straight into the chat", await p.getByRole("dialog", { name: "Chat with taylor" }).count() === 1 && (await p.getByText("You there?").count()) > 0);
await A.back(); await A.back();
// Trip chat opens straight into its screen, actions in the menu
await A.call("/src/lib/chat-groups.ts", "createGroup", { name: "Kansas loop", members: [tId] });
await A.tab("Yours"); await A.tab("Friends"); await p.waitForTimeout(800);
await p.getByRole("button", { name: /Kansas loop/ }).click(); await p.waitForTimeout(1500);
check("trip chat opens on its own screen", await p.getByRole("dialog", { name: "Chat with Kansas loop" }).count() === 1);
await p.getByRole("button", { name: "More" }).click(); await p.waitForTimeout(400);
await p.screenshot({ path: "tests/browser/.run/sc/53-group-menu.png" });
check("menu has the group actions", await p.getByRole("button", { name: "Everyone on the map" }).count() === 1 && await p.getByRole("button", { name: "Leave this chat" }).count() === 1);
check("back closes the menu first", (await A.back()) === "closed" && (await p.getByRole("dialog", { name: "Chat with Kansas loop" }).count()) === 1);
check("then the chat", (await A.back()) === "closed" && !(await p.getByRole("dialog", { name: "Chat with Kansas loop" }).count()));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
