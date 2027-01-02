// Videos and files in chats: shrunk/packed on the phone, uploaded straight to R2, verified by the server,
// shown as bubbles, played/opened through links, fallback text for older apps, the camera's video mode,
// and the new Send to… screen (multi-pick).
// Needs: r2-mock-run.mjs on 8098 and the dev server with R2_ENDPOINT=http://127.0.0.1:8098 etc.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080", R2 = "http://127.0.0.1:8098";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 700)); };
const ctl = async (q = "") => (await fetch(`${R2}/__ctl?${q}`)).json();
await ctl("reset=1");
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["camera", "microphone"] });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const back = () => page.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); return hideCoveringSheet() ? "closed" : "EXIT"; }).then(async (r) => { await page.waitForTimeout(600); return r; });
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, call, errs, tab, ctx, back };
}
const A = await person("ann"), B = await person("bea"), C = await person("cal");
const F = "/src/lib/friends.ts", M = "/src/lib/messages.ts";
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call(F, "acceptFriend", { code }); await C.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const aId = (await B.call(F, "listFriends")).ok[0].id;
const friendsOfA = (await A.call(F, "listFriends")).ok;
const bId = friendsOfA.find((f) => f.name === "bea").id, cId = friendsOfA.find((f) => f.name === "cal").id;
const toB = { kind: "friend", id: bId }, toA = { kind: "friend", id: aId };

// ---- 1. Shrinking and packing, on the phone ----
const prep = await A.page.evaluate(async () => {
  // A 3-second 960x540 video, drawn on a canvas, with a tone.
  const canvas = document.createElement("canvas"); canvas.width = 960; canvas.height = 540;
  const g = canvas.getContext("2d");
  const stream = canvas.captureStream(30);
  try { const ac = new AudioContext(); const osc = ac.createOscillator(); const dest = ac.createMediaStreamDestination(); osc.connect(dest); osc.start(); stream.addTrack(dest.stream.getAudioTracks()[0]); } catch {}
  const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus") ? "video/webm;codecs=vp8,opus" : "video/webm", videoBitsPerSecond: 6_000_000 });
  const parts = []; rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  let f = 0; const draw = setInterval(() => { f++; for (let i = 0; i < 40; i++) { g.fillStyle = `hsl(${(f * 9 + i * 37) % 360} 80% 50%)`; g.fillRect((i * 97 + f * 13) % 960, (i * 53 + f * 7) % 540, 120, 90); } }, 33);
  rec.start(500); await new Promise((r) => setTimeout(r, 3000)); rec.stop(); await new Promise((r) => (rec.onstop = r)); clearInterval(draw);
  const raw = new File(parts, "clip.webm", { type: "video/webm" });
  window.__raw = raw;
  const cm = await import("/src/lib/chat-media.ts"); const vs = await import("/src/lib/video-shrink.ts");
  const out = { rawSize: raw.size, encoders: { vp9: typeof VideoEncoder !== "undefined" ? (await VideoEncoder.isConfigSupported({ codec: "vp09.00.10.08", width: 640, height: 360 })).supported : false, avc: typeof VideoEncoder !== "undefined" ? (await VideoEncoder.isConfigSupported({ codec: "avc1.42001f", width: 640, height: 360 })).supported : false } };
  const ticks = [];
  try {
    const v = await cm.prepareMedia(raw, "video", (d) => ticks.push(d));
    window.__video = v;
    out.video = { size: v.blob.size, type: v.type, thumb: v.thumb.length, thumbJpeg: v.thumb.startsWith("data:image/jpeg"), media: v.media, ticks: ticks.length, lastTick: ticks.at(-1) };
  } catch (e) { out.videoErr = String(e?.message ?? e); }
  // A long text file (packs well) and noise (doesn't).
  const text = Array.from({ length: 6000 }, (_, i) => `Row ${i}, Nicodemus KS, visited ${2020 + (i % 6)}-0${1 + (i % 9)}-1${i % 9}\n`).join("");
  const doc = new File([text], "trip-log.csv", { type: "text/csv" });
  const noise = new File([crypto.getRandomValues(new Uint8Array(60000))], "photo.jpg", { type: "image/jpeg" });
  const d = await cm.prepareMedia(doc, "file"); const n = await cm.prepareMedia(noise, "file");
  window.__doc = d; window.__docText = text; window.__noise = n;
  out.doc = { orig: doc.size, size: d.blob.size, gz: d.media.gz, type: d.type };
  out.noise = { orig: noise.size, size: n.blob.size, gz: n.media.gz, type: n.type };
  // Unpacking gives the original back.
  out.roundTrip = (await (await vs.unpackFile(d.blob, "text/csv")).text()) === text;
  return out;
});
console.log("encoders here:", JSON.stringify(prep.encoders), "raw video", prep.rawSize);
check("a video is made smaller before it goes (or fails clearly)", prep.video ? prep.video.size < prep.rawSize : /shrink|encode/i.test(prep.videoErr ?? ""), prep);
if (prep.video) {
  check("the shrunk video is 720p at most", Math.max(prep.video.media.w, prep.video.media.h) <= 1280 && prep.video.media.w > 0, prep.video);
  check("it has a still for the bubble (a JPEG)", prep.video.thumbJpeg && prep.video.thumb < 120000, prep.video);
  check("it knows how long it is", prep.video.media.seconds >= 2 && prep.video.media.seconds <= 4, prep.video.media);
  check("shrinking reports progress", prep.video.ticks > 1, prep.video);
}
check("a text file is gzipped (much smaller)", prep.doc.gz === true && prep.doc.size < prep.doc.orig / 4 && prep.doc.type === "application/gzip", prep.doc);
check("noise isn't (zipping wouldn't help)", prep.noise.gz === false && prep.noise.type === "image/jpeg", prep.noise);
check("unpacking gives back the same file", prep.roundTrip);

// ---- 2. Upload straight to R2 and send ----
const sent = await A.page.evaluate(async ([toB]) => {
  const cm = await import("/src/lib/chat-media.ts");
  const out = {};
  if (window.__video) out.video = await cm.sendPrepared(toB, "m-vid" + Date.now().toString(36), window.__video).catch((e) => ({ error: String(e?.message ?? e) }));
  out.doc = await cm.sendPrepared(toB, "m-doc" + Date.now().toString(36), window.__doc).catch((e) => ({ error: String(e?.message ?? e) }));
  return out;
}, [toB]);
check("the file sends", sent.doc === "sent", sent);
if (prep.video) check("the video sends", sent.video === "sent", sent);
let bucket = await ctl();
const vidKey = bucket.keys.find((k) => k.key.startsWith("video/")), docKey = bucket.keys.find((k) => k.key.startsWith("file/"));
check("the phone uploaded to R2 itself (signed address, no server in between)", (bucket.state.directPuts ?? 0) >= (prep.video ? 2 : 1), bucket.state);
check("the file is stored zipped", docKey && docKey.type === "application/gzip" && docKey.key.endsWith(".gz") && docKey.size === prep.doc.size, docKey);
if (prep.video) check("the video is stored at its shrunk size", vidKey && vidKey.size === prep.video.size && /video\/(mp4|webm)/.test(vidKey.type), vidKey);

// ---- 3. What Bea sees ----
const rows = (await B.call(M, "listThread", { thread: toA, media: true })).ok ?? [];
const vRow = rows.find((r) => r.kind === "video"), fRow = rows.find((r) => r.kind === "file");
check("the file arrives as a file, with its name and size", fRow && fRow.media?.name === "trip-log.csv" && fRow.media?.gz === true && fRow.media?.size === prep.doc.orig && fRow.media?.bytes === prep.doc.size, fRow);
if (prep.video) check("the video arrives with its still and length", vRow && (vRow.thumb.startsWith("data:image/jpeg") || /^https?:\/\//.test(vRow.thumb)) && vRow.media?.seconds >= 2, vRow && { ...vRow, thumb: vRow.thumb.slice(0, 30) });
const oldRows = (await B.call(M, "listThread", { thread: toA })).ok ?? [];
check("an older app gets a line of text instead", oldRows.some((r) => r.kind === "text" && /trip-log\.csv.*update the app/.test(r.body)) && !oldRows.some((r) => r.kind === "file"), oldRows.map((r) => [r.kind, r.body]));
if (prep.video) check("…and for the video too", oldRows.some((r) => r.kind === "text" && /video.*update the app/i.test(r.body)) && !oldRows.some((r) => r.kind === "video"));
const legacy = (await B.call(M, "listMessages", { id: aId })).ok ?? [];
check("the oldest apps too", legacy.some((r) => /update the app/.test(r.body ?? "")), legacy.map((r) => r.body));
// Opening: a link, the bytes, unzipped.
const opened = await B.page.evaluate(async ([toA, id, vid]) => {
  const m = await import("/src/lib/messages.ts"); const vs = await import("/src/lib/video-shrink.ts");
  const { image } = await m.loadThreadPhoto({ data: { thread: toA, id, link: true } });
  const blob = await (await fetch(image)).blob();
  const text = await (await vs.unpackFile(blob, "text/csv")).text();
  let vlen = null;
  if (vid) { const v = await m.loadThreadPhoto({ data: { thread: toA, id: vid, link: true } }); vlen = (await (await fetch(v.image)).blob()).size; }
  return { link: image.slice(0, 40), isLink: /^https?:/.test(image), rows: text.split("\n").length, starts: text.slice(0, 30), vlen };
}, [toA, fRow?.id, vRow?.id]);
check("opening the file gets a link and the original file back", opened.isLink && opened.rows === 6001 && opened.starts.startsWith("Row 0, Nicodemus"), opened);
if (prep.video) check("the video plays from a link", opened.vlen === prep.video.size, opened);

// ---- 4. The server says no ----
const no = {};
no.exe = await A.call(M, "startUpload", { thread: toB, kind: "file", size: 1000, name: "setup.exe", type: "application/octet-stream", gz: false });
no.big = await A.call(M, "startUpload", { thread: toB, kind: "video", size: 200 * 1024 * 1024, name: "v.mp4", type: "video/mp4", gz: false });
no.stranger = await B.call(M, "startUpload", { thread: { kind: "friend", id: cId }, kind: "file", size: 10, name: "a.txt", type: "text/plain", gz: false });
no.ghost = await A.call(M, "sendToThread", { thread: toB, id: "m-ghost" + stamp, kind: "file", ref: `file/${crypto.randomUUID()}.txt`, media: { name: "a.txt", type: "text/plain", size: 10 } });
no.reuse = await A.call(M, "sendToThread", { thread: toB, id: "m-again" + stamp, kind: "file", ref: docKey?.key, media: { name: "again.csv", type: "text/csv", size: 10, gz: true } });
no.badref = await A.call(M, "sendToThread", { thread: toB, id: "m-bad" + stamp, kind: "file", ref: "../secret", media: { name: "a.txt", type: "text/plain", size: 10 } });
check("risky files are turned away", Boolean(no.exe.err), no.exe);
check("too-big uploads are turned away", Boolean(no.big.err), no.big);
check("no uploads to someone who isn't your friend", Boolean(no.stranger.err), no.stranger);
check("a message for a file that was never uploaded is refused", Boolean(no.ghost.err), no.ghost);
check("someone else's upload can't be reused", Boolean(no.reuse.err), no.reuse);
check("a made-up storage key is refused", Boolean(no.badref.err), no.badref);

// ---- 5. In the chat screen ----
async function openChat(P, name) {
  await P.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await P.page.waitForTimeout(1500);
  await P.page.getByText(name, { exact: true }).first().click(); await P.page.waitForTimeout(2500);
}
await openChat(B, "ann");
const bp = B.page;
await bp.screenshot({ path: "tests/browser/.run/media-chat0.png" });
check("Bea sees the file bubble", (await bp.getByRole("button", { name: "Open trip-log.csv" }).count()) === 1);
if (prep.video) {
  check("Bea sees the video bubble", (await bp.getByRole("button", { name: /^Play the video/ }).count()) === 1);
  await bp.getByRole("button", { name: /^Play the video/ }).click(); await bp.waitForTimeout(2500);
  const player = await bp.evaluate(() => { const v = document.querySelector('[role=dialog][aria-label=Video] video'); return v ? { src: v.currentSrc.slice(0, 30), ready: v.readyState, dur: v.duration } : null; });
  check("tapping plays it", player && /^http/.test(player.src) && player.ready >= 1, player);
  await bp.getByRole("dialog", { name: "Video" }).getByRole("button", { name: "Close" }).click(); await bp.waitForTimeout(500);
}
await bp.screenshot({ path: "tests/browser/.run/media-chat.png" });
// Bea sends a file from the chat: + → File.
await bp.getByRole("button", { name: "Send a photo or a place" }).click(); await bp.waitForTimeout(400);
check("the + sheet has Video and File", (await bp.getByRole("button", { name: "Video", exact: true }).count()) === 1 && (await bp.getByRole("button", { name: "File", exact: true }).count()) === 1);
await bp.screenshot({ path: "tests/browser/.run/media-attach.png" });
await B.back();
await bp.locator('input[aria-label="Pick a file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Packing list\n".repeat(4000)) });
await bp.waitForTimeout(400);
const during = await bp.evaluate(() => document.body.innerText.includes("notes.txt"));
await bp.waitForTimeout(3500);
check("the file shows while it goes, then as sent", during && (await bp.getByRole("button", { name: "Open notes.txt" }).count()) === 1);
const inA = (await A.call(M, "listThread", { thread: toB, media: true })).ok ?? [];
check("…and Ann has it", inA.some((r) => r.kind === "file" && r.media?.name === "notes.txt" && r.media?.gz === true));
// A failed upload stays with Retry.
await ctl("failPut=1");
await bp.locator('input[aria-label="Pick a file"]').setInputFiles({ name: "later.txt", mimeType: "text/plain", buffer: Buffer.from("x".repeat(5000)) });
await bp.waitForTimeout(2500);
check("a failed upload stays in the chat with Retry", (await bp.getByRole("button", { name: "Retry" }).count()) === 1);
await ctl("failPut=0");
await bp.getByRole("button", { name: "Retry" }).click(); await bp.waitForTimeout(3000);
check("Retry sends it", (await bp.getByRole("button", { name: "Open later.txt" }).count()) === 1 && !(await bp.getByRole("button", { name: "Retry" }).count()));
// Long-press menu on a file.
const fb = bp.getByRole("button", { name: "Open notes.txt" });
const box = await fb.boundingBox();
await bp.mouse.move(box.x + 20, box.y + 15); await bp.mouse.down(); await bp.waitForTimeout(700); await bp.mouse.up(); await bp.waitForTimeout(400);
check("the message menu has Open or share", (await bp.getByRole("button", { name: "Open or share" }).count()) === 1);
await B.back();

// ---- 6. The tab bar's camera: Video → record → Send to… (several people) ----
const ap = A.page;
await ap.getByRole("button", { name: "Take a picture to send" }).click(); await ap.waitForTimeout(2500);
check("the camera has Photo and Video", (await ap.getByRole("radio", { name: "Video" }).count()) === 1);
await ap.getByRole("radio", { name: "Video" }).click(); await ap.waitForTimeout(300);
await ap.getByRole("button", { name: "Record a video" }).click(); await ap.waitForTimeout(2600);
const clockText = await ap.evaluate(() => [...document.querySelectorAll("[aria-live=polite]")].map((e) => e.textContent).join("|"));
check("recording shows a clock", /0:0[1-3] \/ 1:00/.test(clockText), clockText);
await ap.screenshot({ path: "tests/browser/.run/media-recording.png" });
await ap.getByRole("button", { name: "Stop recording" }).click(); await ap.waitForTimeout(1200);
check("the clip plays back before sending", (await ap.locator('video[aria-label="Your video"]').count()) === 1);
await ap.getByRole("button", { name: "Send to…" }).click(); await ap.waitForTimeout(1200);
const sheet = ap.getByRole("dialog", { name: "Send the video" });
check("Send to… opens for the video", (await sheet.count()) === 1);
const hint = await sheet.innerText();
check("it shows it's being made smaller (or is ready)", /Making it smaller|Ready|shrink/i.test(hint), hint.slice(0, 200));
await sheet.getByPlaceholder("Search friends and trip chats").fill("be"); await ap.waitForTimeout(300);
const afterSearch = await sheet.getByRole("button", { name: /^bea/ }).count();
const calHidden = !(await sheet.getByRole("button", { name: /^cal/ }).count());
check("search narrows the list", afterSearch >= 1 && calHidden);
await sheet.getByPlaceholder("Search friends and trip chats").fill("");
await sheet.getByRole("button", { name: /^bea/ }).first().click();
await sheet.getByRole("button", { name: /^cal/ }).first().click();
check("picking two shows Send to 2", (await sheet.getByRole("button", { name: "Send to 2" }).count()) === 1);
await ap.screenshot({ path: "tests/browser/.run/media-sendto.png" });
await sheet.getByRole("button", { name: "Send to 2" }).click();
await ap.waitForTimeout(12000);
const shrinkOk = Boolean(prep.video);
const toBea = ((await B.call(M, "listThread", { thread: toA, media: true })).ok ?? []).filter((r) => r.kind === "video").length;
const toCal = ((await C.call(M, "listThread", { thread: { kind: "friend", id: aId }, media: true })).ok ?? []).filter((r) => r.kind === "video").length;
if (shrinkOk) check("both got the video", toBea === 2 && toCal === 1, { toBea, toCal, note: await ap.evaluate(() => document.body.innerText.slice(-300)) });
else check("without a shrinker the sheet says why", /shrink|encode|can't/i.test(await ap.evaluate(() => document.body.innerText)), {});

// ---- 7. The fancier sheet elsewhere: a place card ----
// (SendToSheet is shared: "I'm here", a day, the camera's photos.)
check("no page errors", !A.errs.length && !B.errs.length && !C.errs.length, [...A.errs, ...B.errs, ...C.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
process.exit(fails ? 1 : 0);
