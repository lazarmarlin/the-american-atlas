// A drawing in the open beside the other person's messages (like writing "Send nose" next to them), sent in
// two pieces: on their phone, where the two sides of the chat are swapped, it stays in one piece, the same
// shape, in the open space on their side (not over their messages), and on screen. And a circle around one
// of their messages stays around it.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { const m = await import(mod); return m[fn](data === undefined ? undefined : { data }); }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ana", 390), B = await person("ben", 360);
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends"))[0].id;
const bId = (await A.call("/src/lib/friends.ts", "listFriends"))[0].id;
const say = (who, to, id, body) => who.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: to }, id: `m-${id}${stamp}`, kind: "text", body });
await say(B, aId, "b1", "I just hope this awkward conversation doesnt cause a delay you know what I mean. Like there's never a right time to mention it");
await say(B, aId, "b2", "Oh I updated btw");
await say(B, aId, "b3", "Draw me something let me see");
await say(A, bId, "a1", "Oh okay");
const openChat = async (page, name) => { await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await page.waitForTimeout(1500); await page.getByText(name, { exact: true }).first().click(); await page.waitForTimeout(4500); };
await openChat(A.page, "ben");
const p = A.page;
const upd = await p.getByText("Oh I updated btw", { exact: true }).boundingBox();
const okay = await p.getByText("Oh okay", { exact: true }).boundingBox();
// Ana writes in the open space right of Ben's messages: a zigzag "word" by "Oh I updated", a pause (it's sent),
// then a second "word" lower down, just left of her own "Oh okay".
const zig = async (x, y, w) => { await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(x + (i * w) / 12, y + (i % 2 ? -16 : 16)); await p.mouse.up(); };
await p.getByTestId("ink-pen").click(); await p.waitForTimeout(300);
await zig(upd.x + upd.width + 40, upd.y + upd.height / 2, 110);
await p.waitForTimeout(3600); // the pause sends the first piece
await zig(okay.x - 150, okay.y - 10, 100);
await p.waitForTimeout(3600);
await p.getByRole("button", { name: "Done drawing" }).click(); await p.waitForTimeout(1500);
// The drawing's pieces, and Ben's own bubbles, where they are on a screen.
const measure = (page) => page.evaluate(() => {
  const inks = [...document.querySelectorAll('[data-testid="ink"]')].map((g) => { const r = g.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }).sort((a, b) => a.y - b.y);
  const bubbles = [...document.querySelectorAll("[data-bubble]")].map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, text: el.textContent.slice(0, 20) }; });
  return { inks, bubbles, vw: innerWidth };
});
await p.getByText("Oh okay", { exact: true }).scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
const onA = await measure(p);
check("Ana's drawing is two pieces", onA.inks.length === 2, onA.inks);
await openChat(B.page, "ana");
await B.page.getByTestId("ink").first().waitFor({ timeout: 20000 }).catch(() => {});
await B.page.getByText("Oh okay", { exact: true }).scrollIntoViewIfNeeded(); await B.page.waitForTimeout(800);
const onB = await measure(B.page);
check("Ben sees both pieces", onB.inks.length === 2, onB.inks);
if (onA.inks.length === 2 && onB.inks.length === 2) {
  const gap = (m) => ({ dx: Math.round(m.inks[1].x - m.inks[0].x), dy: Math.round(m.inks[1].y - m.inks[0].y) });
  const ga = gap(onA), gb = gap(onB);
  check("on Ben's phone the drawing keeps its shape: the pieces sit the same way to each other", Math.abs(ga.dx - gb.dx) < 6 && Math.abs(ga.dy - gb.dy) < 30, { ana: ga, ben: gb });
  check("…the same size", onB.inks.every((r, i) => Math.abs(r.w - onA.inks[i].w) < 4 && Math.abs(r.h - onA.inks[i].h) < 4), { a: onA.inks, b: onB.inks });
  check("…and on screen", onB.inks.every((r) => r.x >= 0 && r.x + r.w <= onB.vw), onB.inks);
  // Ben's own messages are on his right now: the drawing went to the open space, not over them.
  const over = onB.inks.flatMap((r) => onB.bubbles.filter((b) => /Oh I updated|Draw me some/.test(b.text)).map((b) => Math.max(0, Math.min(r.x + r.w, b.x + b.w) - Math.max(r.x, b.x)) * Math.max(0, Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y)) / (r.w * r.h)));
  check("…in the open space, not over Ben's messages", over.every((f) => f < 0.25), over.map((f) => Math.round(f * 100) + "%"));
  // Still by the same messages, up and down.
  const rowOf = (m, text) => m.bubbles.find((b) => b.text.startsWith(text));
  const dyA = onA.inks[0].y - rowOf(onA, "Oh I updated").y, dyB = onB.inks[0].y - rowOf(onB, "Oh I updated").y;
  check("…next to the same message", Math.abs(dyA - dyB) < 20, { dyA, dyB });
}
// A circle around Ben's long message (on Ana's left), seen by Ben (on his right).
await p.getByText("I just hope this awkward", { exact: false }).scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
const long = await p.getByText("I just hope this awkward", { exact: false }).boundingBox();
await p.getByTestId("ink-pen").click(); await p.waitForTimeout(300);
const cx = long.x + long.width / 2, cy = long.y + long.height / 2, rx = long.width / 2 + 12, ry = long.height / 2 + 10;
await p.mouse.move(cx - rx, cy); await p.mouse.down();
for (let i = 1; i <= 28; i++) { const a = (i / 28) * Math.PI * 2; await p.mouse.move(cx - Math.cos(a) * rx, cy - Math.sin(a) * ry); }
await p.mouse.up(); await p.waitForTimeout(3600);
await p.getByRole("button", { name: "Done drawing" }).click(); await p.waitForTimeout(4000);
await B.page.getByText("I just hope this awkward", { exact: false }).scrollIntoViewIfNeeded(); await B.page.waitForTimeout(800);
const circled = await B.page.evaluate(() => {
  const g = [...document.querySelectorAll('[data-testid="ink"]')].map((x) => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const m = [...document.querySelectorAll("[data-bubble]")].find((el) => el.textContent.startsWith("I just hope")).getBoundingClientRect();
  return { dx: Math.round(g.x + g.width / 2 - (m.x + m.width / 2)), dy: Math.round(g.y + g.height / 2 - (m.y + m.height / 2)) };
});
check("a circle around Ben's message is around it on Ben's phone too", Math.abs(circled.dx) < 30 && Math.abs(circled.dy) < 20, circled);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
