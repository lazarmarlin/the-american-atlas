// Swipe to reply with a mouse (the web): drag a message right, pause past the line, let go — even
// with the mouse running ahead of the bubble or let go outside it — and the reply box opens; the
// message slides back and the reply arrow goes away.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
async function person(tag, viewport) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, call, tab, errs };
}
// A laptop browser: a mouse, a wide window.
const A = await person("ana", { width: 390, height: 844 }), B = await person("ben", { width: 390, height: 844 });
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}a`, kind: "text", body: "Lol" });
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}b`, kind: "text", body: "Thats allowed?" });
const p = A.page;
await A.tab("Friends"); await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(500);
await p.locator(".app-sheet").getByText("ben", { exact: true }).first().click(); await p.waitForTimeout(1800);
await p.getByRole("button", { name: /^Message ben/ }).click(); await p.waitForTimeout(3000);
const bubble = p.getByText("Thats allowed?", { exact: true }).first();
const b = await bubble.boundingBox();
if (!b) { console.log("FAIL no bubble"); process.exit(1); }
// Fast: the mouse jumps 120px right in two moves (ahead of the bubble), holds, and lets go there.
await p.mouse.move(b.x + 10, b.y + b.height / 2); await p.mouse.down();
await p.mouse.move(b.x + 70, b.y + b.height / 2); await p.mouse.move(b.x + 130, b.y + b.height / 2);
await p.waitForTimeout(350);
await p.mouse.up(); await p.waitForTimeout(700);
const box = p.getByTestId("reply-box");
check("drag right with the mouse, pause, let go: the reply box opens", (await box.count()) === 1 && /Thats allowed\?/.test(await box.innerText()), await box.innerText().catch(() => ""));
const moved = await bubble.evaluate((el) => el.closest("[style*='translate']")?.style.transform ?? "");
check("…the message slides back, no arrow left behind", !/translateX\((?!0)/.test(moved) && (await p.locator("svg.lucide-reply").count()) === 0, moved);
await p.getByRole("button", { name: "Cancel reply" }).click(); await p.waitForTimeout(300);
// Let go far outside the message (out over the chat).
const b2 = await p.getByText("Lol", { exact: true }).first().boundingBox();
await p.mouse.move(b2.x + 8, b2.y + b2.height / 2); await p.mouse.down();
await p.mouse.move(b2.x + 300, b2.y + 160, { steps: 2 }); await p.mouse.move(b2.x + 120, b2.y + b2.height / 2, { steps: 3 });
await p.waitForTimeout(350);
await p.mouse.move(b2.x + 600, b2.y + 300); await p.mouse.up(); await p.waitForTimeout(700);
check("…let go outside it: still replies, nothing stuck", (await box.count()) === 1 && /Lol/.test(await box.innerText()) && (await p.locator("svg.lucide-reply").count()) === 0, await box.innerText().catch(() => ""));
// A quick drag that isn't held: no reply, nothing stuck.
await p.getByRole("button", { name: "Cancel reply" }).click(); await p.waitForTimeout(300);
const b3 = await bubble.boundingBox();
await p.mouse.move(b3.x + 10, b3.y + b3.height / 2); await p.mouse.down(); await p.mouse.move(b3.x + 30, b3.y + b3.height / 2, { steps: 2 }); await p.mouse.up(); await p.waitForTimeout(500);
check("a small drag: no reply, and it slides back", (await box.count()) === 0 && (await p.locator("svg.lucide-reply").count()) === 0);

// Pictures from the computer: pasted into the message box, or dragged onto the chat.
const shot = (color) => p.evaluate(async (color) => { const c = document.createElement("canvas"); c.width = 640; c.height = 400; const g = c.getContext("2d"); g.fillStyle = color; g.fillRect(0, 0, 640, 400); g.fillStyle = "#fff"; g.fillRect(40, 40, 200, 80); return c.toDataURL("image/png"); }, color);
const s1 = await shot("#335"), s2 = await shot("#533");
await p.evaluate(async (url) => {
  const blob = await (await fetch(url)).blob(); const dt = new DataTransfer(); dt.items.add(new File([blob], "screenshot.png", { type: "image/png" }));
  const box = document.querySelector("textarea"); box.focus();
  box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, s1);
await p.waitForTimeout(1500);
check("paste a screenshot into the message box: the photo's caption sheet opens", (await p.getByPlaceholder("A line about this photo").count()) === 1);
await p.getByPlaceholder("A line about this photo").fill("Look at this");
await p.getByRole("button", { name: /^Send/ }).last().click(); await p.waitForTimeout(5000);
let got = ((await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok ?? []).filter((m) => m.kind === "photo");
check("…sent: ben gets the photo", got.length === 1, got.length);
const dropAt = await p.locator("textarea").boundingBox();
await p.evaluate(async ([u1, u2, x, y]) => {
  const dt = new DataTransfer();
  for (const [u, n] of [[u1, "a.png"], [u2, "b.png"]]) dt.items.add(new File([await (await fetch(u)).blob()], n, { type: "image/png" }));
  const el = document.elementFromPoint(x, y - 200);
  for (const type of ["dragenter", "dragover"]) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y - 200 }));
  window.__dropDt = dt; window.__dropEl = el;
}, [s1, s2, dropAt.x + 50, dropAt.y]);
await p.waitForTimeout(300);
check("drag two pictures over the chat: it says to drop them", (await p.getByTestId("chat-drop").count()) === 1);
await p.evaluate(() => window.__dropEl.dispatchEvent(new DragEvent("drop", { dataTransfer: window.__dropDt, bubbles: true, cancelable: true })));
await p.waitForTimeout(1200);
check("…drop: both, as an album to send", (await p.getByRole("button", { name: "Send 2 photos" }).count()) === 1 && (await p.getByTestId("chat-drop").count()) === 0);
await p.getByRole("button", { name: "Send 2 photos" }).click(); await p.waitForTimeout(6000);
got = ((await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok ?? []).filter((m) => m.kind === "photo");
check("…ben gets them as one album", got.length === 3 && got.filter((m) => m.album).length === 2, got.map((m) => m.album));
check("no page errors", A.errs.length === 0, A.errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
