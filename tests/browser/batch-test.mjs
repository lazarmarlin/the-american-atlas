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
  return { ctx, page, call, back, tab, errs };
}
const A = await person("lazar"), B = await person("taylor");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const tId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id, aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const p = A.page;
// 1. place cards
const place = { id: "county:55001", state: "WI", lat: 43.97, lon: -89.77 };
const saved = await A.call("/src/lib/marks.ts", "saveMark", { id: "county:55001", name: "Adams County", category: "county", state: "WI", lat: 43.97, lon: -89.77, sys: "", paths: [], visits: [{ id: "v1", visitedOn: "2026-11-25", note: "", photo: "" }] });
check("A has it on the map", !saved.err, saved);
await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: tId }, id: `m-${stamp}pa`, kind: "place", place: { ...place, visitedOn: "2026-11-25" } });
// B claims a visit date but never added it
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}pb`, kind: "place", place: { ...place, visitedOn: "2026-11-25" } });
const th = (await A.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: tId } })).ok;
const pa = th.find((m) => m.id === `m-${stamp}pa`), pb = th.find((m) => m.id === `m-${stamp}pb`);
check("my card: visited", pa?.place?.visited === true, pa?.place);
check("Taylor's card: not visited, no date", pb?.place?.visited === false && pb.place.visitedOn === null, pb?.place);
// 6. tabs fit, in order, no sideways scroll
await p.reload(); await p.waitForTimeout(5000);
const tabs = await p.evaluate(() => { const btns = [...document.querySelectorAll("button[aria-pressed]")].filter((b) => /^(Yours|Near|Add|Trips|Photos|Badges|Recap|Friends)/.test(b.textContent.trim())); const box = btns[0].parentElement; return { order: btns.map((b) => b.textContent.trim().replace(/\d+.*/, "")), scroll: box.scrollWidth - box.clientWidth, right: Math.max(...btns.map((b) => b.getBoundingClientRect().right)) }; });
check("tabs in the new order", tabs.order.join(",") === "Yours,Near,Add,Trips,Photos,Badges,Recap,Friends", tabs.order);
check("all tabs visible, no sideways scroll", tabs.scroll <= 0 && tabs.right <= 360, tabs);
await p.screenshot({ path: "tests/browser/.run/sc/80-tabs.png" });
// 2. back chevron by All friends
await A.tab("Friends"); await p.waitForTimeout(800);
await p.getByText("taylor", { exact: true }).first().click(); await p.waitForTimeout(1800);
check("All friends has a back chevron", await p.getByRole("button", { name: "All friends" }).locator("svg").count() === 1);
await p.screenshot({ path: "tests/browser/.run/sc/81-friend.png" });
await A.back();
// 7. thumbs-up clears just by opening Friends
await A.tab("Yours");
await B.call("/src/lib/reactions.ts", "react", { ownerId: aId, target: "badge:mile:places:1", on: true });
await p.evaluate(async () => { const { useChat } = await import("/src/lib/chat-store.ts"); await useChat.getState().refresh(); });
await p.reload(); await p.waitForTimeout(6000);
const before = (await A.call("/src/lib/messages.ts", "unreadSummary")).ok.likes;
await A.tab("Friends"); await p.waitForTimeout(2500);
const after = (await A.call("/src/lib/messages.ts", "unreadSummary")).ok.likes;
check("opening Friends clears the thumbs-up count", before === 1 && after === 0, { before, after });
check("the new one is highlighted", await p.getByText("New", { exact: true }).count() >= 1);
await p.screenshot({ path: "tests/browser/.run/sc/82-likes.png", fullPage: false });
// 3/4. no "United States" chip
await A.tab("Add"); await p.waitForTimeout(500);
check("no United States chip anywhere", await p.getByRole("button", { name: "United States", exact: true }).count() === 0);
// 5. back from the hold menu while the chat keeps redrawing
await p.getByRole("button", { name: /^Chats/ }).first().click(); await p.waitForTimeout(1500);
await p.getByRole("dialog", { name: "Messages" }).getByText("taylor", { exact: true }).click(); await p.waitForTimeout(2500);
const bubble = await p.getByText("Adams County").last().boundingBox();
await p.mouse.move(bubble.x + 10, bubble.y + 5); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.up(); await p.waitForTimeout(400);
check("menu open", await p.getByText("Copy").count() + await p.getByRole("button", { name: /Unsend|Delete/ }).count() >= 1);
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}x1`, kind: "text", body: "ping" });
await p.waitForTimeout(9000); // several checks and redraws
await A.back();
check("back closes just the menu", await p.getByRole("dialog", { name: "Chat with taylor" }).count() === 1 && await p.getByRole("button", { name: /Unsend for everyone/ }).count() === 0);
await A.back();
check("next back: chat closes, Messages list still open", await p.getByRole("dialog", { name: "Chat with taylor" }).count() === 0 && await p.getByRole("dialog", { name: "Messages" }).count() === 1);
await A.back();
check("then the Messages list", await p.getByRole("dialog", { name: "Messages" }).count() === 0);
// 6b. recap card to a friend
await A.tab("Recap"); await p.waitForTimeout(2500);
await p.getByRole("button", { name: "Send to a friend" }).click(); await p.waitForTimeout(1200);
await p.getByRole("dialog").getByRole("button", { name: "taylor" }).first().click(); await p.getByRole("dialog").getByRole("button", { name: /^Send( to \d+)?$/ }).click();
await p.getByText("Sent to taylor.").waitFor({ timeout: 15000 }).catch(() => {});
const bt = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok;
const card = bt.filter((m) => m.kind === "photo" && m.fromId !== B).at(-1);
check("recap card arrives as a photo in Taylor's chat", card && card.thumb.startsWith("data:image/jpeg"), card && card.kind);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
