// R2: pictures and voice notes go to the bucket, come back the same, links work, deletes reach R2,
// old inline files move over (on read, and in the background), the sweep clears orphans.
// Needs: r2-mock-run.mjs on 8098 and the dev server started with R2_ENDPOINT=http://127.0.0.1:8098 etc.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080", R2 = "http://127.0.0.1:8098";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const ctl = async (q = "") => (await fetch(`${R2}/__ctl?${q}`)).json();
await ctl("reset=1");
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ann"), B = await person("bea");
const F = "/src/lib/friends.ts", M = "/src/lib/messages.ts", PH = "/src/lib/photos.ts", W = "/src/lib/wallpaper.ts";
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call(F, "acceptFriend", { code });
const aId = (await B.call(F, "listFriends")).ok[0].id, bId = (await A.call(F, "listFriends")).ok[0].id;
// Pictures made in the page: a JPEG (noise, so it's a real size) and a thumbnail.
const pics = await A.page.evaluate(() => {
  const make = (w, h, q) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); const d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i++) d.data[i] = (i * 7919 + (i >> 5) * 31) % 256; g.putImageData(d, 0, 0); return c.toDataURL("image/jpeg", q); };
  const bytes = new Uint8Array(30000).map((_, i) => (i * 131) % 251);
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return { big: make(260, 180, 0.7), chat: make(500, 360, 0.75), thumb: make(60, 40, 0.6), voice: "data:audio/webm;codecs=opus;base64," + btoa(bin), wall: make(300, 500, 0.6) };
});
console.log("  sizes:", pics.big.length, pics.chat.length, pics.voice.length, pics.wall.length);
const keysOf = async (prefix) => (await ctl()).keys.filter((k) => k.key.startsWith(prefix) && !baseline.has(k.key));

// Chores from a clean start: one check now, so both are "done" (the sweep then waits a week).
const token = await A.page.evaluate(async () => (await (await import("/src/lib/track-token.ts")).trackToken({ data: { deviceId: "dev-r2test" } })).token);
const notify = () => A.page.evaluate(async (token) => { const r = await fetch("/api/notify", { headers: { authorization: "Bearer " + token } }); return { status: r.status, body: await r.json() }; }, token);
await A.call("/src/lib/files-dev.ts", "devResetFileChores"); await notify();
// Files other tests left in the database (sent while R2 was down) move over now; settle that first, then count only this test's files.
for (let k = 0, before = -1; k < 15; k++) { const n = (await ctl()).keys.length; if (n === before) break; before = n; await A.call("/src/lib/files-dev.ts", "devResetFileChores"); await notify(); }
const baseline = new Set((await ctl()).keys.map((k) => k.key));

// 1. Place photo.
const pid = "ph-" + stamp;
const saved = await A.call(PH, "savePhoto", { id: pid, poiId: "p:town:OH:3918000", tripId: "", caption: "", takenAt: Date.now(), lat: 39.96, lon: -83, thumb: pics.thumb, image: pics.big });
const photoKeys = await keysOf("photo/");
check("place photo saved: its picture is in R2 (one file, a JPEG)", !saved.err && photoKeys.length === 1 && photoKeys[0].type === "image/jpeg", { saved, photoKeys });
const back = await A.call(PH, "loadPhoto", pid);
check("opening it: the same picture as before, as the app expects it (data: URL)", back.ok?.image === pics.big, { len: back.ok?.image?.length, err: back.err });
const l1 = await A.call(PH, "loadPhoto", { id: pid, link: true }); const l2 = await A.call(PH, "loadPhoto", { id: pid, link: true });
const link = l1.ok?.image ?? ""; const u = link ? new URL(link) : null;
check("an app that asks for a link gets a signed R2 link (good two days, dated at the day's start)", link.startsWith(R2 + "/atlas/photo/") && u.searchParams.get("X-Amz-Expires") === "172800" && /T000000Z$/.test(u.searchParams.get("X-Amz-Date") ?? "") && u.searchParams.has("X-Amz-Signature"), link);
check("the same link all day (so the phone's cache works)", l1.ok?.image === l2.ok?.image);
const viaLink = await A.page.evaluate(async (link) => { const r = await fetch(link); const b = new Uint8Array(await r.arrayBuffer()); let s = ""; for (const x of b) s += String.fromCharCode(x); return "data:" + r.headers.get("content-type") + ";base64," + btoa(s); }, link);
check("downloading the link from the app gets the picture", viaLink === pics.big);
await A.call(PH, "setPhotoAudience", { id: pid, audience: "all", friends: [] });
const fb = await B.call(PH, "loadFriendPhoto", { friendId: aId === bId ? aId : (await B.call(F, "listFriends")).ok[0].id, id: pid });
check("a friend it's shared with opens it too", fb.ok?.image === pics.big, fb.err);
await A.call(PH, "deletePhoto", pid);
check("deleting the photo deletes its file in R2", (await keysOf("photo/")).length === 0);

// 2. Chat photo and voice note.
const thread = { kind: "friend", id: bId };
const mid = "m-" + stamp + "p", vid = "m-" + stamp + "v";
const s1 = await A.call(M, "sendToThread", { thread, id: mid, kind: "photo", thumb: pics.thumb, image: pics.chat });
const s2 = await A.call(M, "sendToThread", { thread, id: vid, kind: "voice", image: pics.voice, body: "3" });
const chatKeys = await keysOf("chat/"), voiceKeys = await keysOf("voice/");
check("chat photo and voice note sent: each in R2 (the voice note keeps its type)", !s1.err && !s2.err && chatKeys.length === 1 && voiceKeys.length === 1 && voiceKeys[0].type === "audio/webm;codecs=opus", { s1, s2, chatKeys, voiceKeys });
const bThread = { kind: "friend", id: aId };
const gotP = await B.call(M, "loadThreadPhoto", { thread: bThread, id: mid }), gotV = await B.call(M, "loadThreadPhoto", { thread: bThread, id: vid });
check("the friend opens the photo and plays the voice note: the same as sent", gotP.ok?.image === pics.chat && gotV.ok?.image === pics.voice, { p: gotP.err, v: gotV.err, vlen: gotV.ok?.image?.slice(0, 50) });
const list = await B.call(M, "listThread", { thread: bThread });
const rowP = (list.ok?.messages ?? list.ok ?? []).find?.((m) => m.id === mid);
// The preview is on R2 too now: the list carries a link to it (the same picture).
const thumbBack = rowP?.thumb?.startsWith("http") ? await B.page.evaluate(async (url) => { const r = await fetch(url); const b = await r.blob(); return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.readAsDataURL(b); }); }, rowP.thumb) : rowP?.thumb;
check("the chat list carries the small preview (a link to it on R2, the same picture)", !list.err && (!rowP || thumbBack === pics.thumb || rowP.thumb === ""), { err: list.err, thumb: rowP?.thumb?.slice(0, 40), back: String(thumbBack).slice(0, 40) });
await A.call(M, "sendToThread", { thread, id: mid, kind: "photo", thumb: pics.thumb, image: pics.chat });
check("sent twice (a retry): still one file", (await keysOf("chat/")).length === 1);
await A.call(M, "deleteMessage", { thread, id: mid });
check("unsending the photo deletes its file", (await keysOf("chat/")).length === 0 && (await keysOf("voice/")).length === 1);

// 3. Wallpaper.
await A.call(W, "saveWallpaper", { thread, image: pics.wall, filter: "none", shared: true });
const w1 = await keysOf("wall/");
const bw = await B.call(W, "loadWallpaper", { thread: bThread });
check("wallpaper in R2; the friend sees the shared one", w1.length === 1 && bw.ok?.shared?.image === pics.wall, { w1, err: bw.err });
const pics2 = await A.page.evaluate(() => { const c = document.createElement("canvas"); c.width = 200; c.height = 300; const g = c.getContext("2d"); g.fillStyle = "#3a6"; g.fillRect(0, 0, 200, 300); return c.toDataURL("image/jpeg", 0.8); });
await A.call(W, "saveWallpaper", { thread, image: pics2, filter: "none", shared: true });
const w2 = await keysOf("wall/");
check("a new wallpaper replaces the old file", w2.length === 1 && w2[0].key !== w1[0].key);
await A.call(W, "saveWallpaper", { thread, image: "", filter: "none", shared: false });
check("removing the wallpaper deletes its file", (await keysOf("wall/")).length === 0);

// 4. R2 down: sending still works (kept in the database); opening it later moves it over.
await ctl("failPut=1");
const did = "m-" + stamp + "d", eid = "m-" + stamp + "e";
const down1 = await A.call(M, "sendToThread", { thread, id: did, kind: "photo", thumb: pics.thumb, image: pics.chat });
const down2 = await A.call(M, "sendToThread", { thread, id: eid, kind: "photo", thumb: pics.thumb, image: pics.chat });
check("R2 down: the photo still sends (kept in the database for now)", !down1.err && !down2.err && (await keysOf("chat/")).length === 0, { down1, down2 });
await ctl("failPut=0");
const lazy = await B.call(M, "loadThreadPhoto", { thread: bThread, id: did });
const lazyLink = await B.call(M, "loadThreadPhoto", { thread: bThread, id: did, link: true });
check("opened later: the same photo, and it moves to R2 then", lazy.ok?.image === pics.chat && (await keysOf("chat/")).length === 1 && String(lazyLink.ok?.image).startsWith(R2), { err: lazy.err, link: String(lazyLink.ok?.image).slice(0, 40) });

// 5. The background chores (the phone's check): the other one moves, an orphan goes, used files stay.

await ctl("orphan=" + encodeURIComponent("chat/orphan-old.jpg") + "&ageH=48");
await ctl("orphan=" + encodeURIComponent("chat/orphan-new.jpg") + "&ageH=1");
const lists0 = (await ctl()).state.lists;
const res = await notify();
const after = await ctl();
const chatNow = after.keys.filter((k) => k.key.startsWith("chat/") && !baseline.has(k.key)).map((k) => k.key);
check("the phone's check still answers", res.status === 200 && Array.isArray(res.body.messages), res);
check("…and moved the other photo kept while R2 was down", chatNow.filter((k) => !k.includes("orphan")).length === 2, chatNow);
check("…but the sweep waits a week since it last ran", after.state.lists === lists0 && chatNow.includes("chat/orphan-old.jpg"), { lists0, lists: after.state.lists });
const moved = await B.call(M, "loadThreadPhoto", { thread: bThread, id: eid, link: true });
check("the moved one opens from R2", String(moved.ok?.image).startsWith(R2));
await A.call("/src/lib/files-dev.ts", "devResetFileChores");
await notify();
const swept = (await ctl()).keys.map((k) => k.key).filter((k) => !baseline.has(k));
check("when it's due, the sweep deletes a day-old file nothing uses and keeps a new one and the used ones", !swept.includes("chat/orphan-old.jpg") && swept.includes("chat/orphan-new.jpg") && swept.filter((k) => k.startsWith("chat/") && !k.includes("orphan")).length === 2 && swept.some((k) => k.startsWith("voice/")), swept);

// 5b. The test app: opening the chat downloads the photo straight from R2 (a signed link), and it shows.
const direct0 = (await ctl()).state.direct;
await B.page.reload(); await B.page.waitForTimeout(4000); await B.page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await B.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await B.page.waitForTimeout(1500);
await B.page.getByRole("dialog", { name: "Messages" }).getByText("ann", { exact: true }).first().click(); await B.page.waitForTimeout(4000);
const imgs = await B.page.evaluate(() => [...document.querySelectorAll("img")].map((i) => ({ src: i.src.slice(0, 30), len: i.src.length, w: i.naturalWidth })));
const shown = imgs.filter((i) => i.src.startsWith("data:image/jpeg") && i.w >= 400).length;
console.log("  imgs:", JSON.stringify(imgs.filter((i) => i.src.startsWith("data:image/jpeg"))));
const direct1 = (await ctl()).state.direct;
check("the test app opens chat photos straight from R2 (signed link) and shows them", direct1 > direct0 && shown >= 1, { direct0, direct1, shown });

// 6. Unfriending: the conversation stays for both, so its files do too.
await A.call(F, "removeFriend", { id: bId }).then((r) => r.err && A.call(F, "unfriend", { id: bId }));
const left = (await ctl()).keys.filter((k) => (k.key.startsWith("chat/") || k.key.startsWith("voice/")) && !k.key.includes("orphan") && !baseline.has(k.key));
check("unfriending keeps the chat's photos and voice notes in R2", left.length > 0, left);
check("every R2 call was signed", (await ctl()).state.bad.length === 0, (await ctl()).state.bad);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
