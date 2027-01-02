import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
const A = await person("ann"), B = await person("bob"), C = await person("cal");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call("/src/lib/friends.ts", "acceptFriend", { code }); await C.call("/src/lib/friends.ts", "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const ids = Object.fromEntries((await A.call("/src/lib/friends.ts", "listFriends")).ok.map((f) => [f.name, f.id]));
const annId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const mid = (n) => `m-${stamp}${n}`;
const v = (d) => [{ id: "v:aaaa-1111", visitedOn: d, note: "", photo: "" }];
await A.call("/src/lib/marks.ts", "saveMark", { id: "county:55001", name: "x", category: "county", state: "WI", lat: 43.97, lon: -89.77, sys: "", paths: [], visits: v("2026-10-05") });
await A.call("/src/lib/marks.ts", "saveMark", { id: "p:historic:KS:nicodemus", name: "x", category: "historic", state: "KS", lat: 39.3908, lon: -99.6175, sys: "", paths: [], visits: v("2026-11-24") });
await B.call("/src/lib/marks.ts", "saveMark", { id: "county:20065", name: "x", category: "county", state: "KS", lat: 39.35, lon: -99.88, sys: "", paths: [], visits: v("2026-11-20") });

// 1. Unread + notification store + Friends tab badge + opens on chat
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: annId }, id: mid("t1"), kind: "text", body: "Hey Ann, look at this" });
let un = (await A.call("/src/lib/messages.ts", "unreadSummary")).ok;
check("unread: 1 from bob, preview for the notification", un.friends[ids.bob] === 1 && un.latest[0]?.from === "bob" && un.latest[0].preview.includes("Hey Ann"), un);
const p = A.page;
await p.reload(); await p.waitForFunction(() => !document.body.innerText.includes("Opening the atlas"), null, { timeout: 60000 }); await p.waitForTimeout(2500);
check("Friends tab shows the unread count", await p.getByLabel("1 new", { exact: true }).count() > 0);
await A.tab("Friends"); await p.waitForTimeout(800);
await p.screenshot({ path: "tests/browser/.run/sc/40-friends-unread.png" });
check("friend row shows a new-message count", await p.getByLabel("1 new messages").count() > 0);
await p.getByText("bob", { exact: true }).first().click(); await p.waitForTimeout(2500);
check("opens straight on the chat", await p.getByText("Hey Ann, look at this").count() > 0);
un = (await A.call("/src/lib/messages.ts", "unreadSummary")).ok;
check("reading the chat clears it", !un.friends[ids.bob], un);

// 2. Place card via the composer, canonical name/points; legacy API hides it
await p.getByRole("button", { name: "Send a photo or a place" }).click(); await p.getByRole("button", { name: "Place", exact: true }).click();
await p.getByPlaceholder("Search places you've added").fill("nicod"); await p.getByRole("dialog").getByRole("button", { name: /Nicodemus/ }).click(); await p.waitForTimeout(1500);
const bThread = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: annId } })).ok;
const card = bThread.find((m) => m.kind === "place");
check("place card arrives with the atlas name and points", card?.place?.name === "Nicodemus National Historic Site" && card.place.points === 40 && card.place.visitedOn === "2026-11-24", card);
const spoof = await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: annId }, id: mid("sp"), kind: "place", place: { id: "p:historic:KS:nicodemus", state: "KS", name: "FAKE", points: 9999 } });
const sp = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: annId } })).ok.find((m) => m.id === mid("sp"));
check("a place card can't fake its name or points", !spoof.err && sp.place.name !== "FAKE" && sp.place.points === 40, sp);
const legacy = (await B.call("/src/lib/messages.ts", "listMessages", { id: annId })).ok;
check("older app builds still read the chat (without place cards)", Array.isArray(legacy) && legacy.length >= 1 && !legacy.some((m) => m.kind === "place"));

// 3. Photo with GPS from bob -> ann gets a nearby suggestion
await B.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await B.page.waitForTimeout(1500);
await B.page.getByText("ann", { exact: true }).first().click(); await B.page.waitForTimeout(2000);
await B.page.getByRole("button", { name: "Send a photo or a place" }).click();
const [chooser] = await Promise.all([B.page.waitForEvent("filechooser"), B.page.getByRole("button", { name: "Gallery", exact: true }).click()]);
await chooser.setFiles("tests/browser/fixtures/gps.jpg"); await B.page.waitForTimeout(800);
// A caption first (or none).
await B.page.getByRole("button", { name: /^Send without a caption$|^Send$/ }).click(); await B.page.waitForTimeout(3000);
const ph = (await A.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: ids.bob } })).ok.find((m) => m.kind === "photo");
check("photo keeps where it was taken", ph && ph.lat != null && Math.abs(ph.lat - 43.97) < 0.5, ph && { lat: ph.lat, lon: ph.lon, takenAt: ph.takenAt });
await p.waitForTimeout(8500);
await p.getByRole("button", { name: "See the photo" }).last().click(); await p.waitForTimeout(1500);
await p.screenshot({ path: "tests/browser/.run/sc/41-photo-viewer.png" });
check("tap a photo: full-size viewer", await p.getByRole("dialog", { name: "Photo" }).count() === 1);
check("back closes the viewer", (await A.back()) === "closed" && !(await p.getByRole("dialog", { name: "Photo" }).count()));
// long-press the photo bubble
const bubble = p.getByRole("button", { name: "See the photo" }).last();
const box = await bubble.boundingBox();
await p.mouse.move(box.x + box.width / 2, box.y + box.height - 4); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); await p.waitForTimeout(400);
check("long-press opens the message menu", await p.getByRole("dialog", { name: "Message" }).count() === 1);
await p.getByRole("button", { name: "Add to a place on my map" }).click(); await p.waitForTimeout(500);
await p.screenshot({ path: "tests/browser/.run/sc/42-near-suggestion.png" });
check("the menu closes when the picker opens", !(await p.getByRole("dialog", { name: "Message" }).count()));
const sugg = p.getByRole("dialog", { name: "Add this photo to a place" }).getByRole("button", { name: /Adams County/ });
check("suggests the place near where it was taken", await sugg.count() > 0);
await sugg.first().click(); await p.waitForTimeout(2000);
const mine = (await A.call("/src/lib/photos.ts", "listPhotos")).ok;
check("added with the photo's own location", mine.length === 1 && mine[0].poiId === "county:55001" && Math.abs(mine[0].lat - 43.97) < 0.5, mine.map((x) => [x.poiId, x.lat]));

// 4. Delete: unsend own, delete-for-me received
await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: ids.bob }, id: mid("un"), kind: "text", body: "oops" });
await A.call("/src/lib/messages.ts", "deleteMessage", { thread: { kind: "friend", id: ids.bob }, id: mid("un") });
check("unsend removes it for both", !(await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: annId } })).ok.some((m) => m.id === mid("un")));
const r = await A.call("/src/lib/messages.ts", "deleteMessage", { thread: { kind: "friend", id: ids.bob }, id: mid("t1") });
check("delete someone else's: gone for you, still there for them", r.ok?.removed === "you" && !(await A.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: ids.bob } })).ok.some((m) => m.id === mid("t1")) && (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: annId } })).ok.some((m) => m.id === mid("t1")));
check("can't delete in someone else's chat", !!(await C.call("/src/lib/messages.ts", "deleteMessage", { thread: { kind: "friend", id: ids.bob }, id: mid("t1") })).err);

// 5. Reactions
const bp = (await A.call("/src/lib/friends.ts", "loadFriend", { id: ids.bob })).ok;
check("friend page lists recent check-ins", bp.recent?.[0]?.target === "visit:county:20065|v:aaaa-1111", bp.recent);
// Bob's page: out of the chat, Friends › bob › his badges.
for (let i = 0; i < 4 && (await p.getByRole("dialog").count()); i++) { await p.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await p.waitForTimeout(400); }
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith("Friends") && b.getAttribute("aria-pressed") !== null)?.click()); await p.waitForTimeout(900);
await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(500);
await p.locator(".app-sheet").getByText("bob", { exact: true }).first().click(); await p.waitForTimeout(1500);
await p.locator(".app-sheet").getByRole("button", { name: "Badges" }).last().click(); await p.waitForTimeout(800);
await p.getByRole("button", { name: "Thumbs-up" }).first().click(); await p.waitForTimeout(1200);
await p.screenshot({ path: "tests/browser/.run/sc/43-thumbs.png" });
const bun = (await B.call("/src/lib/messages.ts", "unreadSummary")).ok;
check("owner sees a new thumbs-up", bun.likes === 1, bun);
const likes = (await B.call("/src/lib/reactions.ts", "recentLikes")).ok;
check("likes list says who and what", likes[0]?.from === "ann" && /visit to Graham County/.test(likes[0].label), likes);
check("seen after looking", (await B.call("/src/lib/messages.ts", "unreadSummary")).ok.likes === 0);
check("can't thumbs-up a non-friend", !!(await B.call("/src/lib/reactions.ts", "react", { ownerId: ids.cal, target: "badge:x", on: true })).err);

// 6. Group chat
const g = (await A.call("/src/lib/chat-groups.ts", "createGroup", { name: "Route 66 trip", members: [ids.bob, ids.cal] })).ok;
check("trip chat created", /^cg-/.test(g?.id ?? ""), g);
check("can't add a non-friend", !!(await B.call("/src/lib/chat-groups.ts", "createGroup", { name: "x", members: [ids.cal] })).err);
const calId = ids.cal;
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "group", id: g.id }, id: mid("g1"), kind: "text", body: "Meet at the Blue Swallow" });
const cun = (await C.call("/src/lib/messages.ts", "unreadSummary")).ok;
check("group member gets it unread (even not friends with the sender)", cun.groups[g.id] === 1 && cun.latest[0].from === "bob", cun);
const cl = (await C.call("/src/lib/messages.ts", "listThread", { thread: { kind: "group", id: g.id } })).ok;
check("group messages carry the sender's name", cl[0]?.fromName === "bob");
// live dots: bob shares live with ann
await B.call("/src/lib/live-share.ts", "setLiveViewers", [annId]);
await B.call("/src/lib/live-share.ts", "pushLiveTrail", { points: [[35.0, -106.6, Date.now() - 5000], [35.01, -106.61, Date.now()]], deviceId: "abcdef1234" });
await p.reload(); await p.waitForTimeout(6000);
await A.tab("Friends"); await p.waitForTimeout(800);
await p.getByRole("button", { name: /Route 66 trip/ }).click(); await p.waitForTimeout(2500);
await p.screenshot({ path: "tests/browser/.run/sc/44-group.png" });
check("group page shows the conversation", await p.getByText("Meet at the Blue Swallow").count() > 0);
await p.getByRole("button", { name: "More" }).click(); await p.waitForTimeout(400);
await p.getByRole("button", { name: "Everyone on the map" }).click(); await p.waitForTimeout(2500);
const z = await p.evaluate(() => window.__atlasMap.getCenter());
check("everyone on the map: fits to bob's live dot", Math.abs(z.lat - 35.0) < 1.5 && Math.abs(z.lng + 106.6) < 1.5, z);
await A.tab("Friends"); await p.waitForTimeout(600);
if (!(await p.getByRole("button", { name: "More" }).count())) { await p.getByRole("button", { name: /Route 66 trip/ }).click(); await p.waitForTimeout(1500); }
await p.getByRole("button", { name: "More" }).click(); await p.waitForTimeout(400);
await p.getByRole("button", { name: "Share my location" }).click(); await p.waitForTimeout(1500);
const lv = (await A.call("/src/lib/live-share.ts", "liveViewers")).ok.ids;
check("share my location with the group", lv.includes(ids.bob) && lv.includes(ids.cal), lv);
check("back closes the group", (await A.back()) === "closed" && (await p.getByRole("button", { name: "New chat" }).count()) > 0);
await C.call("/src/lib/chat-groups.ts", "leaveGroup", { id: g.id });
check("after leaving, can't read it", !!(await C.call("/src/lib/messages.ts", "listThread", { thread: { kind: "group", id: g.id } })).err);

// 7. Send a place from a place card
await A.tab("Yours"); await p.getByText("Nicodemus National Historic Site").first().click(); await p.waitForTimeout(1200);
const unfold = p.getByRole("button", { name: "Swipe up for details" }); if (await unfold.count()) { await unfold.click(); await p.waitForTimeout(800); }
await p.getByRole("button", { name: "Send to a friend" }).click(); await p.waitForTimeout(1200);
await p.screenshot({ path: "tests/browser/.run/sc/45-send-place.png" });
await p.getByRole("dialog", { name: /Send Nicodemus/ }).getByRole("button", { name: /^cal/ }).first().click(); await p.getByRole("dialog", { name: /Send Nicodemus/ }).getByRole("button", { name: /^Send( to \d+)?$/ }).click(); await p.waitForTimeout(1500);
const cc = (await C.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: annId } })).ok;
check("place card sent from the place card", cc.some((m) => m.kind === "place" && m.place.name.startsWith("Nicodemus")), cc);
// 8. Unfriend keeps the conversation (friends-safe-test has the rest)
await A.call("/src/lib/reactions.ts", "react", { ownerId: ids.cal, target: "badge:mile:places:1", on: true });
const rm = await A.call("/src/lib/friends.ts", "removeFriend", ids.cal); if (rm.err) console.log("removeFriend", rm.err);
await C.call("/src/lib/friends.ts", "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
check("unfriend, then friends again: the conversation is still there", (await C.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: annId } })).ok?.length > 0);
check("no page errors", !A.errs.length && !B.errs.length && !C.errs.length, [...A.errs, ...B.errs, ...C.errs]);
await browser.close();
