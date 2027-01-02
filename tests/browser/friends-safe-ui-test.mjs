// The screens for friend links, requests, removing a friend, the old chat, and leaving a board.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const SHOTS = "tests/browser/.run/sc"; mkdirSync(SHOTS, { recursive: true });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
// Something not found shows up in seconds, not half a minute.
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/privacy.html").catch(() => {});
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const open = async (path = "/") => {
    await page.goto(BASE + path);
    await page.getByRole("button", { name: "Skip" }).click({ timeout: 8000 }).catch(() => {});
  };
  return { page, call, errs, open };
}
const F = "/src/lib/friends.ts", R = "/src/lib/friend-requests.ts", M = "/src/lib/messages.ts", BD = "/src/lib/boards.ts", G = "/src/lib/chat-groups.ts";
const [ana, ben] = await Promise.all([person("Ana"), person("Ben")]);
const shown = (loc, ms = 8000) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);

const pub = (await ana.call(F, "myFriendCode")).ok.code;
await Promise.all([ben.open(`/?friend=${pub}`), ana.open()]);
const sheet = ben.page.getByTestId("friend-link");
check("the link says who it's from first", (await shown(sheet)) && /Ana/.test(await sheet.innerText()));
check("…and what friends can see", await shown(ben.page.getByText(/Friends see each other's places/)));
await ben.page.screenshot({ path: `${SHOTS}/friend-link.png` });
check("nothing's happened yet", (await ana.call(R, "friendRequests")).ok?.length === 0);
await ben.page.getByRole("button", { name: "Send request" }).click();
check("request sent", await shown(ben.page.getByText(/Request sent\. You'll be friends once Ana accepts/)));
await ben.page.getByRole("button", { name: "Close", exact: true }).last().click();

const tab = async (who, name) => { await who.page.evaluate((name) => [...document.querySelectorAll("button")].find((b) => b.textContent?.replace(/[\d+]/g, "").trim() === name)?.click(), name); };
await ana.page.waitForTimeout(500);
await tab(ana, "Friends");
const asks = ana.page.getByTestId("friend-requests");
check("Ana sees the request", (await shown(asks)) && /Ben/.test(await asks.innerText()));
await ana.page.screenshot({ path: `${SHOTS}/friend-requests.png` });
await asks.getByRole("button", { name: "Accept" }).click();
const benRow = ana.page.locator("button", { hasText: "shared trails" }).filter({ hasText: "Ben" });
check("accepted in one tap", await shown(benRow));
const benId = (await ana.call(F, "listFriends")).ok[0].id, anaId = (await ben.call(F, "listFriends")).ok[0].id;

await ana.call(M, "sendToThread", { thread: { kind: "friend", id: benId }, id: `m-${stamp}1`, kind: "text", body: "Sunday dinner at six" });
await ben.call(M, "sendToThread", { thread: { kind: "friend", id: anaId }, id: `m-${stamp}2`, kind: "text", body: "bringing pie" });
await ana.call(G, "createGroup", { name: "Natchez Trace", members: [benId] });
const plan = (await ana.call(BD, "createBoard", { kind: "todo", title: "Packing for the Trace" })).ok.id;
await ana.call(BD, "sendBoardTo", { id: plan, thread: { kind: "friend", id: benId }, role: "edit" });

// Ben has the chat open when Ana removes him.
await ben.open(); await ben.page.waitForTimeout(500);
await tab(ben, "Chats");
await ben.page.locator('[role="dialog"] li button', { hasText: "Ana" }).first().click();
check("Ben's chat has its message box", await shown(ben.page.locator('[role="dialog"] form textarea, [role="dialog"] form [contenteditable]')));

await ana.open(); await ana.page.waitForTimeout(500); await tab(ana, "Friends");
await benRow.first().click();
// Something unread from him: his page opens in the chat.
await ana.page.getByRole("dialog", { name: "Chat with Ben" }).getByRole("button", { name: /Back/ }).first().click().catch(() => {});
await ana.page.getByRole("button", { name: "Remove Ben as a friend…" }).click();
check("the dialog says what goes and what stays", await shown(ana.page.getByText(/You'll stop seeing each other's places, photos, live location and boards\. You both keep this chat, but can't send new messages\. You're still in 1 group together: Natchez Trace\./)));
await ana.page.getByRole("button", { name: "Remove", exact: true }).scrollIntoViewIfNeeded();
await ana.page.screenshot({ path: `${SHOTS}/friend-remove.png` });
await ana.page.getByRole("button", { name: "Remove", exact: true }).click();
const past = ben.page.getByTestId("past-chat");
check("Ben's open chat turns read-only on its own", await shown(past, 20000));
check("…with no message box", !(await ben.page.locator('[role="dialog"] form textarea').first().isVisible().catch(() => false)));
check("…and the messages still there", await shown(ben.page.getByText("bringing pie")));
await ben.page.screenshot({ path: `${SHOTS}/past-chat.png` });
await past.getByRole("button", { name: "Add again" }).click();
check("Add again: request sent", await shown(past.getByText(/Request sent/)));

// Ana's side: under Past chats, and deleting her copy.
await tab(ana, "Chats");
check("Past chats in Messages", await shown(ana.page.getByRole("heading", { name: "Past chats" })));
await ana.page.screenshot({ path: `${SHOTS}/past-chats.png` });
await ana.page.locator('[role="dialog"] li button', { hasText: "Ben" }).first().click();
await shown(ana.page.getByTestId("past-chat"));
await ana.page.getByRole("button", { name: "More" }).first().click();
await ana.page.getByText("Delete conversation").click();
await ana.page.screenshot({ path: `${SHOTS}/delete-conversation.png` });
await ana.page.getByRole("button", { name: "Delete", exact: true }).click();
check("her copy goes", await ana.page.getByRole("heading", { name: "Past chats" }).waitFor({ state: "detached", timeout: 8000 }).then(() => true, () => false));
check("Ben keeps his", (await ben.call(M, "listThread", { thread: { kind: "friend", id: anaId } })).ok?.length >= 2);

// The People list on a board.
const again = (await ana.call(R, "newFriendInvite")).ok.code;
await ben.call(R, "openLink", { code: again });
await ana.call(BD, "sendBoardTo", { id: plan, thread: { kind: "friend", id: benId }, role: "edit" });
await ben.open(); await ben.page.waitForTimeout(500); await tab(ben, "Boards");
await ben.page.getByText("Packing for the Trace").first().click();
const people = ben.page.getByTestId("board-people");
check("the board lists its people", (await shown(people)) && /Ana/.test(await people.innerText()));
await people.getByRole("button", { name: "Leave" }).click();
await people.scrollIntoViewIfNeeded();
await ben.page.screenshot({ path: `${SHOTS}/board-people.png` });
await people.getByRole("button", { name: "Leave" }).click();
await ben.page.waitForTimeout(800);
check("Ben left it", !!(await ben.call(BD, "openBoard", { id: plan })).err);

await ana.open("/?settings=account");
const privacy = ana.page.getByTestId("friend-privacy");
check("the dates setting is in Account", await shown(privacy));
await privacy.scrollIntoViewIfNeeded(); await ana.page.screenshot({ path: `${SHOTS}/friend-privacy.png` });
check("no page errors", !ana.errs.length && !ben.errs.length, [...ana.errs, ...ben.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
