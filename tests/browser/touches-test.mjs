// Chat touches: scroll to new messages, no system copy menu, swipe-and-hold to reply, crying reaction, slimmer message box.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, call, tab, errs };
}
const F = "/src/lib/friends.ts", M = "/src/lib/messages.ts";
const A = await person("lazar"), B = await person("taylor");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call(F, "acceptFriend", { code });
const toA = { kind: "friend", id: (await B.call(F, "listFriends")).ok[0].id };
const toB = { kind: "friend", id: (await A.call(F, "listFriends")).ok[0].id };
// A long thread so it scrolls.
for (let i = 0; i < 30; i++) { const r = await (i % 2 ? A : B).call(M, "sendToThread", { thread: i % 2 ? toB : toA, id: `m-${stamp}x${i}`, kind: "text", body: `Message number ${i} about the drive` }); if (i < 2 || r.err) console.log("seed", i, JSON.stringify(r).slice(0, 200)); }
const p = A.page;
await A.tab("Friends"); await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(500);
await p.getByText("taylor", { exact: true }).first().click(); await p.waitForTimeout(1500);
const msgBtn = p.getByRole("button", { name: /^Message taylor/ });
if (await msgBtn.count()) { await msgBtn.click(); await p.waitForTimeout(1500); }
check("chat open", (await p.getByRole("dialog", { name: "Chat with taylor" }).count()) === 1);
const gap = () => p.evaluate(() => { const n = document.querySelector(".chat-messages"); return n.scrollHeight - n.scrollTop - n.clientHeight; });
check("opens at the newest message", (await gap()) < 30, await gap());

// 1. Incoming message while at the bottom: scrolls to it.
const refresh = () => p.evaluate(async () => { const { useChat } = await import("/src/lib/chat-store.ts"); await useChat.getState().refresh?.(); });
console.log("send1", JSON.stringify(await B.call(M, "sendToThread", { thread: toA, id: `m-${stamp}in1`, kind: "text", body: "Incoming while you watch" })).slice(0,300));
await refresh(); await p.waitForTimeout(4500);
const seen = await p.getByText("Incoming while you watch").count();
check("incoming message shows up", seen > 0);
check("and the chat scrolled down to it", (await gap()) < 30, await gap());
// Reading further up: no jump, a New message button instead.
await p.evaluate(() => { const n = document.querySelector(".chat-messages"); n.scrollTop = 0; n.dispatchEvent(new Event("scroll")); });
await p.waitForTimeout(300);
await B.call(M, "sendToThread", { thread: toA, id: `m-${stamp}in2`, kind: "text", body: "Another one while you scroll back" });
await refresh(); await p.waitForTimeout(4500);
const top = await p.evaluate(() => document.querySelector(".chat-messages").scrollTop);
check("reading older messages: stays put", top < 50, top);
const pill = p.getByRole("button", { name: /New message/ });
check("New message button shows", (await pill.count()) === 1);
await p.screenshot({ path: "tests/browser/.run/sc/touch-1-pill.png" });
await pill.click(); await p.waitForTimeout(900);
check("tapping it goes to the newest", (await gap()) < 30 && (await pill.count()) === 0, await gap());

// 2. No system copy menu: the bubbles aren't selectable / have no callout, and contextmenu is cancelled.
const bubbleSel = await p.evaluate(() => {
  const el = [...document.querySelectorAll(".chat-messages *")].find((e) => e.textContent === "Another one while you scroll back");
  const cs = getComputedStyle(el);
  const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  return { user: cs.userSelect || cs.webkitUserSelect, callout: cs.webkitTouchCallout ?? "n/a", blocked: ev.defaultPrevented };
});
check("message text can't be selected and the system menu is blocked", bubbleSel.user === "none" && bubbleSel.blocked, bubbleSel);

// 3. Swipe right and hold to reply.
const target = p.locator(".chat-messages").getByText("Message number 28 about the drive", { exact: true }).last();
const box = await target.boundingBox();
const bubble = await target.evaluateHandle((el) => el.closest("[style*='transition'], [style*='transform']") ?? el.parentElement);
async function swipe(dx, holdMs) {
  const sx = box.x + 20, sy = box.y + box.height / 2;
  await bubble.evaluate((el, [sx, sy, dx, holdMs]) => new Promise(async (done) => {
    const ev = (type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientX: x, clientY: sy, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", sx);
    for (let i = 1; i <= 8; i++) { await new Promise((r) => setTimeout(r, 16)); ev("pointermove", sx + (dx * i) / 8); }
    await new Promise((r) => setTimeout(r, holdMs));
    window.__mid = { transform: el.style.transform, armed: !!document.querySelector(".chat-messages .bg-accent svg") };
    ev("pointerup", sx + dx);
    done();
  }), [sx, sy, dx, holdMs]);
  await p.waitForTimeout(400);
  return p.evaluate(() => window.__mid);
}
let mid = await swipe(80, 60);
check("quick swipe slides the message", /translateX\(\d+/.test(mid.transform), mid);
check("but a quick swipe doesn't reply", (await p.getByText(/^Reply to /).count()) === 0);
mid = await swipe(30, 400);
check("short swipe held doesn't reply", (await p.getByText(/^Reply to /).count()) === 0, mid);
mid = await swipe(80, 400);
check("swipe right and hold: reply arrow lights up", mid.armed, mid);
await p.screenshot({ path: "tests/browser/.run/sc/touch-2-reply.png" });
check("and letting go starts a reply to that message", (await p.getByText(/^Reply to /).count()) === 1);
// The keyboard comes up for the reply: the message box has focus (even after the touch's late
// mouse events, which on a phone land on the message and take focus away).
check("…with the keyboard up: the message box has focus", await p.evaluate(() => document.activeElement?.getAttribute("placeholder") === "Message"));
await p.evaluate(() => document.activeElement?.blur());
await bubble.evaluate((el, [sx, sy]) => new Promise(async (done) => {
  const ev = (type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: "touch", isPrimary: true, clientX: x, clientY: sy, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
  ev("pointerdown", sx);
  for (let i = 1; i <= 8; i++) { await new Promise((r) => setTimeout(r, 16)); ev("pointermove", sx + (80 * i) / 8); }
  await new Promise((r) => setTimeout(r, 400));
  ev("pointerup", sx + 80);
  // What the phone's late mouse events do: take the focus off the box.
  await new Promise((r) => setTimeout(r, 30));
  document.activeElement?.blur();
  done();
}), [box.x + 20, box.y + box.height / 2]);
await p.waitForTimeout(600);
check("…and stays up when the touch's mouse events take the focus right after", await p.evaluate(() => document.activeElement?.getAttribute("placeholder") === "Message"));
const back = await bubble.evaluate((el) => el.style.transform);
check("message slides back", !back || back === "none", back);
check("no menu opened from the swipe", (await p.getByRole("button", { name: "Copy" }).count()) === 0);

// 4. Long press still opens our menu, with the crying reaction.
await bubble.evaluate((el) => el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 8, pointerType: "touch", isPrimary: true, clientX: el.getBoundingClientRect().x + 20, clientY: el.getBoundingClientRect().y + 10, button: 0, buttons: 1 })));
await p.waitForTimeout(700);
await bubble.evaluate((el) => el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 8, pointerType: "touch", isPrimary: true, button: 0 })));
await p.waitForTimeout(400);
const cry = p.getByRole("button", { name: "React 😢" });
check("long press opens the menu with 😢", (await cry.count()) === 1);
await p.screenshot({ path: "tests/browser/.run/sc/touch-3-menu.png" });
await cry.click(); await p.waitForTimeout(1500);
const list = (await B.call(M, "listThread", { thread: toA })).ok;
const reacted = list.find((m) => m.body === "Message number 28 about the drive");
check("crying reaction saved on the server", reacted?.reactions?.cry === 1, reacted?.reactions);
check("and shown on the message", (await p.locator(".chat-messages").getByText("😢").count()) > 0);

// 4b. Edit your own message.
await p.getByRole("button", { name: "Cancel reply" }).click().catch(() => {});
const mineMsg = p.locator(".chat-messages").getByText("Message number 29 about the drive", { exact: true }).last();
await mineMsg.evaluate((el) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 9, pointerType: "touch", isPrimary: true, clientX: r.x + 10, clientY: r.y + 5, button: 0, buttons: 1 })); });
await p.waitForTimeout(700);
await mineMsg.evaluate((el) => el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 9, pointerType: "touch", isPrimary: true, button: 0 })));
await p.waitForTimeout(400);
check("your message's menu has Edit", (await p.getByRole("button", { name: "Edit" }).count()) === 1);
await p.getByRole("button", { name: "Edit" }).click(); await p.waitForTimeout(400);
check("the box holds the message to edit", (await p.getByPlaceholder("Message").inputValue()) === "Message number 29 about the drive" && (await p.getByText("Editing your message").count()) === 1);
await p.getByPlaceholder("Message").fill("Message number 29, fixed the typo");
await p.screenshot({ path: "tests/browser/.run/sc/touch-5-edit.png" });
await p.getByRole("button", { name: "Save the edit" }).click(); await p.waitForTimeout(1500);
check("edited in place, marked Edited", (await p.locator(".chat-messages").getByText("Message number 29, fixed the typo").count()) === 1 && (await p.locator(".chat-messages").getByText(/Edited/).count()) >= 1);
const afterEdit = (await B.call(M, "listThread", { thread: toA })).ok;
const ed = afterEdit.find((m) => m.id === `m-${stamp}x29`);
check("the other person sees the edit", ed?.body === "Message number 29, fixed the typo" && ed?.edited === true, ed);
check("box is empty again after the edit", (await p.getByPlaceholder("Message").inputValue()) === "");
const theirs = afterEdit.find((m) => m.id === `m-${stamp}x28`);
const tryOther = await B.call(M, "editMessage", { thread: toA, id: `m-${stamp}x29`, body: "hijack" });
check("can't edit someone else's message", !!tryOther.err, tryOther);
// Their message: no Edit.
await target.evaluate((el) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 10, pointerType: "touch", isPrimary: true, clientX: r.x + 10, clientY: r.y + 5, button: 0, buttons: 1 })); });
await p.waitForTimeout(700);
await target.evaluate((el) => el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 10, pointerType: "touch", isPrimary: true, button: 0 })));
await p.waitForTimeout(400);
check("their message has no Edit", (await p.getByRole("button", { name: "Edit" }).count()) === 0 && !!theirs);
await p.keyboard.press("Escape"); await p.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); hideCoveringSheet(); }); await p.waitForTimeout(500);

// 5. Slimmer message box.
const form = await p.getByPlaceholder("Message").evaluate((el) => {
  const r = el.getBoundingClientRect(); const f = el.closest("form").getBoundingClientRect();
  return { boxW: r.width, boxH: r.height, formH: f.height, btns: [...el.closest("form").querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().width)) };
});
check("message box is wider and shorter", form.boxW >= 245 && form.boxH <= 41, form);
await p.getByPlaceholder("Message").fill("ok"); await p.waitForTimeout(200);
await p.screenshot({ path: "tests/browser/.run/sc/touch-4-box.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS", JSON.stringify(form));
await browser.close();
