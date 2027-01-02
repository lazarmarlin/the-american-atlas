import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation", "camera"], geolocation: { latitude: 36.16, longitude: -86.78 } });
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
const F = "/src/lib/friends.ts";
const A = await person("ann"), B = await person("bea");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call(F, "acceptFriend", { code });
const aId = (await B.call(F, "listFriends")).ok[0].id;
const bId = (await A.call(F, "listFriends")).ok[0].id;
// Ann picks a frog avatar, so the "you" stickers and the peek show it.
await A.call("/src/lib/profile.ts", "saveProfile", { name: "ann", photo: "", markerIcon: "frog", markerColor: "#9ed68a" }).catch(() => {});
await A.page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); const s = useSettings.getState(); s.setMarkerIcon?.("frog"); s.setMarkerColor?.("#9ed68a"); });
await B.page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); const s = useSettings.getState(); s.setMarkerIcon?.("raccoon"); s.setMarkerColor?.("#e58ab0"); });
await B.call("/src/lib/profile.ts", "saveProfile", { name: "bea", photo: "", markerIcon: "raccoon", markerColor: "#e58ab0" }).catch(() => {});

async function openChat(P, name) {
  if (!(await P.getByRole("dialog", { name: "Messages" }).count())) {
    await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click({ timeout: 8000 }).catch(async (e) => { await P.screenshot({ path: "tests/browser/.run/fun/open-fail.png" }); throw e; });
    await P.waitForTimeout(1500);
  }
  await P.getByRole("button", { name: new RegExp(name) }).first().click(); await P.waitForTimeout(1500);
  return (await P.getByRole("dialog", { name: `Chat with ${name}` }).count()) === 1;
}
check("ann opens the chat with bea", await openChat(A.page, "bea"));
check("bea opens the chat with ann", await openChat(B.page, "ann"));

// 1. In the chat: bea's avatar peeks in the corner on ann's screen.
await A.page.waitForSelector(".chat-peek", { timeout: 12000 }).catch(() => {});
check("bea's avatar shows in the corner for ann", (await A.page.locator(".chat-peek").count()) === 1 && (await A.page.getByText("bea is in the chat").count()) === 1);
check("and ann's for bea", (await B.page.locator(".chat-peek").count()) === 1);
// 2. Typing dots.
await B.page.locator("textarea").fill("hold on, typing a long one");
await A.page.waitForSelector(".chat-typing", { timeout: 8000 }).catch(() => {});
check("bea typing: dots by her avatar", (await A.page.locator(".chat-typing").count()) === 1);
await A.page.screenshot({ path: "tests/browser/.run/fun/peek-typing.png" });
await B.page.locator("textarea").fill("");

// 3. Stickers: the button in the box opens the drawer; tapping one sends it.
await A.page.getByRole("button", { name: "Stickers", exact: true }).click(); await A.page.waitForTimeout(800);
check("sticker drawer opens with your stickers", (await A.page.getByRole("button", { name: "Send Hi!" }).count()) === 1);
await A.page.screenshot({ path: "tests/browser/.run/fun/tray-you.png" });
await A.page.getByRole("button", { name: "On the road" }).click(); await A.page.waitForTimeout(500);
check("and the road ones", (await A.page.getByRole("button", { name: "Send Hangry" }).count()) === 1);
await A.page.screenshot({ path: "tests/browser/.run/fun/tray-road.png" });
await A.page.getByRole("button", { name: "Send Hangry" }).click(); await A.page.waitForTimeout(600);
await A.page.getByRole("button", { name: "Stickers", exact: true }).click(); await A.page.waitForTimeout(500);
await A.page.getByRole("button", { name: "Send Hi!" }).click(); await A.page.waitForTimeout(2500);
check("ann sees her two stickers", (await A.page.getByRole("img", { name: "Hangry" }).count()) === 1 && (await A.page.getByRole("img", { name: "Hi!" }).count()) === 1);
await B.page.waitForTimeout(4500);
check("bea gets them", (await B.page.getByRole("img", { name: "Hangry" }).count()) === 1 && (await B.page.getByRole("img", { name: "Hi!" }).count()) === 1);
const avatarInSticker = await B.page.evaluate(() => { const svg = [...document.querySelectorAll('svg[aria-label="Hi!"]')].pop(); return svg?.querySelector("image")?.getAttribute("href")?.slice(0, 22) ?? ""; });
check("the Hi! sticker has ann's avatar in it", avatarInSticker.startsWith("data:image/png"), avatarInSticker);
const stored = await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId }, have: [] });
const st = stored.ok?.filter((m) => m.kind === "sticker") ?? [];
check("stored as stickers with ann's frog", st.length === 2 && st.every((m) => m.sticker?.icon === "frog" && m.body === ""), st.map((m) => m.sticker));
await B.page.screenshot({ path: "tests/browser/.run/fun/stickers-in-chat.png" });

// 4. Ann leaves: her avatar goes from bea's screen.
await A.page.getByRole("button", { name: "Back" }).first().click(); await A.page.waitForTimeout(500);
await B.page.waitForFunction(() => !document.querySelector(".chat-peek"), null, { timeout: 9000 }).catch(() => {});
check("ann left: her avatar is gone from bea's chat", (await B.page.locator(".chat-peek").count()) === 0);
const board = await A.call("/src/lib/messages.ts", "messageBoard");
check("chat list preview says it was a sticker", JSON.stringify(board.ok ?? "").includes("Hi!"), board.ok?.find?.((r) => r.thread.id === bId));

// 5. Streak rules (days in the viewer's time zone).
const unit = await A.page.evaluate(async () => {
  const { streakFrom } = await import("/src/lib/chat-pulse.ts");
  const zone = "America/Chicago";
  const noon = (daysAgo) => { const d = new Date(); d.setUTCHours(18, 0, 0, 0); return d.getTime() - daysAgo * 86400000; };
  const h = (daysAgo, mine, theirs) => ({ hour: noon(daysAgo), mine, theirs });
  const now = noon(0) + 3600000; // 1 pm Chicago
  return {
    five: streakFrom([0, 1, 2, 3, 4].map((d) => h(d, true, true)), zone, now),
    notYet: streakFrom([1, 2, 3].map((d) => h(d, true, true)).concat([h(0, true, false)]), zone, now),
    broken: streakFrom([0, 1, 3, 4].map((d) => h(d, true, true)), zone, now),
    oneSided: streakFrom([0, 1, 2].map((d) => h(d, true, false)), zone, now),
    lateNight: streakFrom([{ hour: noon(1) + 5.5 * 3600000, mine: true, theirs: true }, h(2, true, true)], zone, now),
  };
});
check("5 days in a row, today done: 5, nothing pending", unit.five.days === 5 && unit.five.endsAt === null, unit.five);
check("today only you so far: still 3, ends tonight", unit.notYet.days === 3 && unit.notYet.today.me && !unit.notYet.today.them && unit.notYet.endsAt > 0, unit.notYet);
check("a missed day breaks it", unit.broken.days === 2, unit.broken);
check("only one of you texting isn't a streak", unit.oneSided.days === 0, unit.oneSided);
check("11:30 pm counts for that day (local, not UTC)", unit.lateNight.days === 2, unit.lateNight);
const real = await A.call("/src/lib/chat-pulse.ts", "chatPulse", { thread: { kind: "friend", id: bId }, zone: "America/New_York" });
check("today: only ann has sent, so no streak yet", real.ok?.streak?.days === 0 && real.ok.streak.today.me === true && real.ok.streak.today.them === false, real);
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: "m-" + stamp + "zz", kind: "text", body: "lol" });
const real2 = await A.call("/src/lib/chat-pulse.ts", "chatPulse", { thread: { kind: "friend", id: bId }, zone: "America/New_York" });
check("both sent today: day 1", real2.ok?.streak?.days === 1 && real2.ok.streak.endsAt === null, real2.ok?.streak);
const list = await A.call("/src/lib/chat-pulse.ts", "myStreaks", { zone: "America/New_York" });
check("a 1-day streak doesn't show in the list yet", list.ok && Object.keys(list.ok).length === 0, list);
await A.call("/src/lib/chat-pulse.ts", "chatPulse", { thread: { kind: "friend", id: bId }, gone: true, zone: "America/New_York" });

// 6. Streak in the header (as the chat would show a 12-day one), the sheet, and the cheer.
check("ann back in the chat", await openChat(A.page, "bea"));
await A.page.waitForTimeout(1500);
const fake = (days, them) => A.page.evaluate(async ([days, them, bId]) => {
  const { usePulse } = await import("/src/lib/chat-pulse-live.ts");
  const cur = usePulse.getState();
  usePulse.setState({ key: `friend:${bId}`, pulse: { here: cur.pulse?.here ?? [], streak: { days, today: { me: true, them }, endsAt: them ? null : Date.now() + 2 * 3600000 } } });
}, [days, them, bId]);
await fake(12, false);
await A.page.waitForTimeout(200);
check("header shows 🔥12 with an hourglass", (await A.page.getByRole("button", { name: "12-day streak, ends soon" }).count()) === 1);
await A.page.getByRole("button", { name: "12-day streak, ends soon" }).click(); await A.page.waitForTimeout(400);
check("the streak sheet explains it", (await A.page.getByText("12 days", { exact: true }).count()) === 1 && (await A.page.getByText(/Waiting on bea/).count()) === 1);
await A.page.screenshot({ path: "tests/browser/.run/fun/streak-sheet.png" });
await A.page.keyboard.press("Escape").catch(() => {});
await A.page.getByRole("button", { name: "Close" }).first().click().catch(() => {});
await A.page.waitForTimeout(300);
await fake(13, true);
await A.page.waitForTimeout(300);
check("streak goes up while you look: a cheer", (await A.page.getByText("13-day streak!").count()) === 1);
await A.page.screenshot({ path: "tests/browser/.run/fun/streak-cheer.png" });
await A.page.waitForTimeout(4500);

// 7. Camera: take a picture, write on it, stick a sticker on, send.
await A.page.getByRole("button", { name: "Take a picture", exact: true }).click(); await A.page.waitForTimeout(500);
await A.page.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Take the picture"); return b && !b.disabled; }, null, { timeout: 10000 }).catch(() => {});
check("camera opens and goes live", (await A.page.getByRole("button", { name: "Take the picture" }).isEnabled().catch(() => false)));
await A.page.screenshot({ path: "tests/browser/.run/fun/camera-live.png" });
await A.page.getByRole("button", { name: "Take the picture" }).click(); await A.page.waitForTimeout(600);
check("picture taken: editor shows it", (await A.page.getByAltText("The picture you took").count()) === 1);
const CAM = A.page.getByRole("dialog", { name: "Camera" });
await CAM.getByRole("button", { name: "Write on it" }).click(); await A.page.waitForTimeout(200);
await A.page.getByRole("textbox", { name: "Caption" }).fill("Made it to the top!"); await A.page.keyboard.press("Enter"); await A.page.waitForTimeout(200);
await CAM.getByRole("button", { name: "Stickers" }).click(); await A.page.waitForTimeout(400);
await CAM.getByRole("button", { name: "Send Made it!" }).click(); await A.page.waitForTimeout(400);
// Drag the sticker up and to the right.
const sb = await A.page.locator("[data-sticker]").first().boundingBox();
await A.page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2); await A.page.mouse.down(); await A.page.mouse.move(sb.x + sb.width / 2 + 70, sb.y + sb.height / 2 - 120, { steps: 6 }); await A.page.mouse.up();
const sb2 = await A.page.locator("[data-sticker]").first().boundingBox();
check("the sticker drags", sb2.x > sb.x + 50 && sb2.y < sb.y - 90, { sb, sb2 });
await A.page.screenshot({ path: "tests/browser/.run/fun/camera-edit.png" });
const before = (await A.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: bId }, have: [] })).ok.filter((m) => m.kind === "photo").length;
await CAM.getByRole("button", { name: "Send", exact: true }).click(); await A.page.waitForTimeout(4000);
check("camera closes after sending", (await A.page.getByRole("dialog", { name: "Camera" }).count()) === 0);
const after = (await A.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: bId }, have: [] })).ok.filter((m) => m.kind === "photo");
check("the picture is in the chat (no location: the app had none to send)", after.length === before + 1 && after.at(-1).lat == null && !!after.at(-1).thumb, after.at(-1) && { lat: after.at(-1).lat });
await A.page.waitForTimeout(500);
await A.page.screenshot({ path: "tests/browser/.run/fun/after-camera.png" });
const thumb = after.at(-1)?.thumb ?? "";
if (thumb) await A.page.evaluate((t) => { const w = window.open(); }, thumb).catch(() => {});
await A.page.evaluate((t) => { document.body.insertAdjacentHTML("beforeend", `<img id="qa-thumb" src="${t}" style="position:fixed;inset:0;z-index:999;width:100%;height:100%;object-fit:contain;background:#000">`); }, thumb);
await A.page.waitForTimeout(300); await A.page.screenshot({ path: "tests/browser/.run/fun/sent-photo.png" });
await A.page.evaluate(() => document.getElementById("qa-thumb")?.remove());

check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
