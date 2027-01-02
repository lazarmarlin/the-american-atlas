// The chat ideas: message effects, conversation weather, living sky, letters, the doodle margin, scratch-to-reveal photos.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 40.0, longitude: -105.0 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page, q = B.page;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
for (let i = 0; i < 6; i++) await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-w${stamp}${i}`, kind: "text", body: `Short note ${i}` });
const openChat = async (page, name) => { await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await page.waitForTimeout(1500); await page.getByText(name, { exact: true }).first().click(); await page.waitForTimeout(3500); };
await openChat(p, "ben"); await openChat(q, "ana");

// 1. Living sky and conversation weather.
check("the living sky is behind the chat", (await p.getByTestId("chat-sky").count()) === 1 && !!(await p.locator("[data-sky]").first().getAttribute("data-sky")));
const chip = p.getByTestId("chat-weather");
check("a weather chip", (await chip.count()) === 1, await chip.getAttribute("data-weather").catch(() => null));
await chip.click(); await p.waitForTimeout(400);
const card = p.getByRole("dialog", { name: "Conversation weather" });
check("tap it: the weather and the week", /This week/.test(await card.textContent()) && /never what they say/.test(await card.textContent()));
await card.getByRole("button", { name: "Got it" }).click(); await p.waitForTimeout(200);
check("Got it hides how it works", !/never what they say/.test(await card.textContent()));
await p.mouse.click(200, 400); await p.waitForTimeout(300);
await chip.click(); await p.waitForTimeout(300);
check("…and it stays hidden", !/never what they say/.test(await p.getByRole("dialog", { name: "Conversation weather" }).textContent()));
await p.mouse.click(200, 400); await p.waitForTimeout(300);

// 2. Message effects: hold Send, pick Slam.
const box = p.getByPlaceholder("Message");
await box.fill("Gloptastic wumble incoming");
const send = p.getByRole("button", { name: "Send", exact: true });
const sb = await send.boundingBox();
await p.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await p.waitForTimeout(400);
const picker = p.getByRole("menu", { name: "Send with an effect" });
check("holding Send opens the effects", (await picker.count()) === 1);
check("…and doesn't send yet", (await p.getByText("Gloptastic wumble incoming").count()) === 0);
await picker.getByRole("menuitem", { name: /Slam/ }).click(); await p.waitForTimeout(2500);
check("sent with the effect", (await p.locator('[data-fx="slam"]').count()) === 1);
const slam = q.locator('[data-fx="slam"]');
await slam.waitFor({ timeout: 20000 }).catch(() => {});
check("the friend gets it with the effect, the tag hidden", (await slam.count()) === 1 && !/fx:/.test(await slam.textContent()), await slam.textContent().catch(() => ""));
await box.fill("Plain one after");
await send.click(); await p.waitForTimeout(1500);
check("a normal tap still sends straight away", (await p.getByText("Plain one after").count()) === 1);

// 3. A letter.
await p.getByRole("button", { name: "Send a photo or a place" }).click(); await p.waitForTimeout(600);
await p.getByRole("button", { name: "Letter" }).click(); await p.waitForTimeout(800);
await p.getByPlaceholder("Dear friend,").fill("Dear Ben, the flumpets are blooming.");
await p.getByRole("radio", { name: /Airmail/ }).click();
await p.getByRole("button", { name: "Seal and post" }).click(); await p.waitForTimeout(3000);
const mineLetter = p.getByTestId("letter-card").last();
check("my letter shows, on its way", (await mineLetter.getAttribute("data-state")) === "travelling" && /flumpets/.test(await mineLetter.textContent()) && /Arrives in/.test(await mineLetter.textContent()), await mineLetter.textContent());
const theirLetter = q.getByTestId("letter-card").last();
await theirLetter.waitFor({ timeout: 20000 }).catch(() => {});
check("their letter is in the air, sealed", (await theirLetter.getAttribute("data-state")) === "travelling" && !/flumpets/.test(await theirLetter.textContent()) && /Airmail/.test(await theirLetter.textContent()), await theirLetter.textContent().catch(() => ""));
const capId = await q.evaluate(() => (document.body.innerHTML.match(/cap_[A-Za-z0-9_-]+/) || [])[0] ?? null);
const all = JSON.stringify((await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok);
const letterCap = (all.match(/cap_[A-Za-z0-9_-]{8,40}/) || [])[0];
const early = letterCap ? await B.call("/src/lib/capsules.ts", "openCapsule", { id: letterCap }) : null;
check("not openable before it lands", !letterCap || (early?.ok && early.ok.open === false), [capId, letterCap, early]);

// 4. Drawing on the chat.
await p.getByTestId("ink-pen").click(); await p.waitForTimeout(400);
check("drawing: the message box gives way to the colors", (await p.getByRole("toolbar", { name: "Drawing" }).count()) === 1 && (await p.getByPlaceholder("Message").isVisible()) === false);
await p.getByRole("button", { name: "Ink #1c7ed6" }).click();
const target = await p.getByText("Plain one after").boundingBox();
// A circle around a message, held a moment mid-stroke so the friend sees it live.
await p.mouse.move(target.x - 10, target.y + target.height / 2); await p.mouse.down();
for (let i = 0; i <= 10; i++) { const a = (i / 20) * Math.PI * 2; await p.mouse.move(target.x + target.width / 2 - Math.cos(a) * (target.width / 2 + 10), target.y + target.height / 2 - Math.sin(a) * 26); }
let sawLive = false;
for (let i = 0; i < 12 && !sawLive; i++) { await q.waitForTimeout(500); sawLive = (await q.getByTestId("ink-live").count()) > 0; }
check("live: the friend watches it being drawn", sawLive);
for (let i = 11; i <= 20; i++) { const a = (i / 20) * Math.PI * 2; await p.mouse.move(target.x + target.width / 2 - Math.cos(a) * (target.width / 2 + 10), target.y + target.height / 2 - Math.sin(a) * 26); }
await p.mouse.up(); await p.waitForTimeout(3500);
check("my drawing is on the chat", (await p.getByTestId("ink").count()) === 1 && (await p.getByTestId("ink-badge").count()) === 1);
check("…not as a message", (await p.getByText("Drew on the chat").count()) === 0);
await p.getByRole("button", { name: "Done drawing" }).click(); await p.waitForTimeout(400);
check("done: the message box is back", await p.getByPlaceholder("Message").isVisible());
await q.getByTestId("ink").first().waitFor({ timeout: 20000 }).catch(() => {});
check("the friend sees it, with a badge saying who", (await q.getByTestId("ink").count()) === 1 && (await q.getByRole("button", { name: "Drawn by ana" }).count()) === 1);
// It sits around the same message on their phone.
const theirs = await q.getByText("Plain one after").boundingBox();
const inkBox = await q.getByTestId("ink").first().boundingBox();
check("…around the same message", inkBox && theirs && Math.abs(inkBox.y + inkBox.height / 2 - (theirs.y + theirs.height / 2)) < 20, [inkBox, theirs]);
check("the stroke is the color picked", (await q.locator('[data-testid="ink"] path').first().getAttribute("stroke")) === "#1c7ed6");
await q.getByRole("button", { name: "Drawn by ana" }).click(); await q.waitForTimeout(300);
check("tap the badge: who drew it", /ana drew this/i.test(await q.getByRole("dialog", { name: "Drawing" }).textContent().catch(() => "")));
await q.mouse.click(30, 300); await q.waitForTimeout(300);
await q.getByRole("button", { name: "Hide drawings" }).click(); await q.waitForTimeout(300);
check("hide drawings", (await q.getByTestId("ink").count()) === 0);
await q.getByRole("button", { name: "Show drawings" }).click(); await q.waitForTimeout(300);
check("show them again", (await q.getByTestId("ink").count()) === 1);
// Mark up one message (Ben, on Ana's message).
await q.getByText("Gloptastic wumble incoming").click({ button: "right" }); await q.waitForTimeout(500);
await q.getByRole("button", { name: "Mark up" }).click(); await q.waitForTimeout(900);
const g = await q.getByText("Gloptastic wumble incoming").boundingBox();
await q.mouse.move(g.x, g.y + g.height + 2); await q.mouse.down();
for (let i = 1; i <= 8; i++) await q.mouse.move(g.x + (i * g.width) / 8, g.y + g.height + 2);
await q.mouse.up(); await q.waitForTimeout(300);
await q.getByRole("button", { name: "Done", exact: true }).click(); await q.waitForTimeout(2500);
check("marked up: an underline on that message", (await q.getByTestId("ink").count()) === 2);
await p.getByRole("button", { name: "Drawn by ben" }).waitFor({ timeout: 20000 }).catch(() => {});
const under = await p.locator('[data-testid="ink"][data-from="' + bId + '"]').boundingBox().catch(() => null);
const gl = await p.getByText("Gloptastic wumble incoming").boundingBox();
check("…and it lands under the same words on her phone", under && gl && Math.abs(under.y - (gl.y + gl.height)) < 16 && Math.abs(under.x - gl.x) < 30, [under, gl]);
check("two artists, two badges", (await p.getByTestId("ink-badge").count()) === 2);
await p.getByRole("button", { name: "Your drawing" }).click(); await p.waitForTimeout(300);
await p.getByRole("dialog", { name: "Drawing" }).getByRole("button", { name: "Erase" }).click(); await p.waitForTimeout(1500);
check("erase my own", (await p.getByTestId("ink").count()) === 1 && (await p.getByRole("button", { name: "Your drawing" }).count()) === 0);
const dot = await p.getByTestId("ink-badge").first().locator("span").boundingBox();
check("badges are tiny dots", dot && dot.width <= 10, dot);
// The eraser: Ben's underline goes from Ana's screen only.
await p.getByTestId("ink-pen").click(); await p.waitForTimeout(300);
await p.getByRole("button", { name: "Eraser" }).click();
const ub = await p.locator('[data-testid="ink"][data-from="' + bId + '"]').boundingBox();
await p.mouse.move(ub.x - 4, ub.y + ub.height / 2); await p.mouse.down(); await p.mouse.move(ub.x + ub.width / 2, ub.y + ub.height / 2, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(800);
check("erasing someone else's: gone here", (await p.getByTestId("ink").count()) === 0);
check("…but still on theirs", (await q.getByTestId("ink").count()) === 1);
// Drawing near the bottom (and past it) doesn't stretch the chat.
await p.getByRole("button", { name: "Ink #e03131" }).click();
const sh = () => p.evaluate(() => document.querySelector(".chat-messages").scrollHeight);
const h0 = await sh();
const mv = await p.locator(".chat-messages").boundingBox();
for (let k = 0; k < 3; k++) {
  await p.mouse.move(mv.x + 60 + k * 40, mv.y + mv.height - 60); await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(mv.x + 60 + k * 40 + i * 3, mv.y + mv.height - 60 + i * 12);
  await p.mouse.up(); await p.waitForTimeout(300);
}
await p.waitForTimeout(3500);
const h1 = await sh();
check("drawing at the bottom doesn't stretch the chat", h1 - h0 < 40, [h0, h1]);
const mineNow = await p.locator('[data-testid="ink"][data-from="' + (await p.evaluate(() => 0)) + '"]').count();
await q.getByTestId("ink").nth(1).waitFor({ timeout: 20000 }).catch(() => {});
check("the friend gets the new drawing", (await q.getByTestId("ink").count()) === 2);
// Ana erases her own with the eraser: gone for both.
await p.getByRole("button", { name: "Eraser" }).click();
const mb = await p.getByTestId("ink").first().boundingBox();
await p.mouse.move(mb.x - 2, mb.y + 4); await p.mouse.down(); await p.mouse.move(mb.x + mb.width + 2, mb.y + mb.height - 4, { steps: 30 }); await p.mouse.up(); await p.waitForTimeout(2500);
check("erasing my own: gone here", (await p.getByTestId("ink").count()) === 0);
await p.getByRole("button", { name: "Done drawing" }).click(); await p.waitForTimeout(300);
let theirsLeft = 2;
for (let i = 0; i < 10 && theirsLeft > 1; i++) { await q.waitForTimeout(2000); theirsLeft = await q.getByTestId("ink").count(); }
check("…and gone from theirs", theirsLeft === 1);
await p.screenshot({ path: "tests/browser/.run/sc/ink-ana.png" });
await q.screenshot({ path: "tests/browser/.run/sc/ink-ben.png" });

// 5. Scratch to reveal.
const pic = await p.evaluate(() => { const k = document.createElement("canvas"); k.width = 400; k.height = 300; const g = k.getContext("2d"); g.fillStyle = "#c33"; g.fillRect(0, 0, 400, 300); return k.toDataURL("image/jpeg").split(",")[1]; });
await p.locator('input[type="file"][accept="image/*"][multiple]').setInputFiles([{ name: "s.jpg", mimeType: "image/jpeg", buffer: Buffer.from(pic, "base64") }]); await p.waitForTimeout(800);
await p.getByLabel("Scratch to reveal").check();
await p.getByRole("button", { name: /^Send without a caption$|^Send$/ }).click(); await p.waitForTimeout(3500);
check("sender: covered, not scratched yet", /not scratched yet/.test(await p.getByTestId("reveal-line").last().textContent().catch(() => "")));
check("sender sees their own photo uncovered", (await p.getByTestId("scratch-cover").count()) === 0);
const cover = q.getByTestId("scratch-cover").last();
await cover.waitFor({ timeout: 25000 }).catch(() => {});
check("friend: the photo comes covered", (await cover.count()) === 1);
await q.waitForTimeout(800);
const cb = await cover.boundingBox();
await q.mouse.move(cb.x + 4, cb.y + 4); await q.mouse.down();
for (let row = 0; row < 9; row++) for (let i = 0; i <= 10; i++) await q.mouse.move(cb.x + (row % 2 ? cb.width - (i * cb.width) / 10 : (i * cb.width) / 10), cb.y + (row * cb.height) / 8);
await q.mouse.up(); await q.waitForTimeout(1200);
check("scratched off: the photo shows", (await q.getByTestId("scratch-cover").count()) === 0);
await q.screenshot({ path: "tests/browser/.run/sc/ideas-friend.png" });
let line = "";
for (let i = 0; i < 12; i++) { await p.waitForTimeout(5000); line = await p.getByTestId("reveal-line").last().textContent(); if (/Revealed/.test(line)) break; }
check("the sender sees it was revealed", /Revealed/.test(line), line);
await p.screenshot({ path: "tests/browser/.run/sc/ideas-sender.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
process.exit(fails ? 1 : 0);
