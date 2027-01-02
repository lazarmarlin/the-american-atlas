// Voice note transcripts, made on the phone: a voice note (a public-domain speech clip, JFK's "ask not")
// gets its words written out under it once the transcriber has downloaded (the first time: ~100 MB).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
// The transcriber comes from its CDN: through the sandbox's proxy here.
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1,localhost" } : undefined;
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", proxy });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const clip = "data:audio/webm;base64," + (await import("node:fs")).readFileSync("tests/browser/fixtures/speech-jfk.webm").toString("base64");
const sent = await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}v`, kind: "voice", body: "11", image: clip });
check("Ben sent a voice note", !sent.err, sent.err);
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("ben", { exact: true }).first().click(); await p.waitForTimeout(3000);
check("it says a transcript is coming", (await p.getByTestId("voice-transcribing").count()) > 0 || (await p.getByTestId("voice-transcript").count()) > 0);
let text = "";
let lastNote = "";
for (let i = 0; i < 120 && !text; i++) {
  await p.waitForTimeout(3000);
  text = (await p.getByTestId("voice-transcript").first().innerText().catch(() => "")) || "";
  const note = (await p.getByTestId("voice-transcribing").first().innerText().catch(() => "")) || "";
  if (note !== lastNote) { console.log("  ", note); lastNote = note; }
  if (await p.getByText("Couldn't transcribe").count()) break;
}
await p.screenshot({ path: "tests/browser/.run/sc/voice-transcript.png" });
console.log("  transcript:", text);
check("the words are written out", /ask not what your country can do for you/i.test(text), text);
const kept = await p.evaluate(() => localStorage.getItem("atlas-transcripts") ?? "");
check("kept on the phone, not worked out again", kept.includes("country"));
await p.reload(); await p.waitForTimeout(3000);
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("ben", { exact: true }).first().click(); await p.waitForTimeout(3000);
check("after a reload it's there straight away", /country/i.test(await p.getByTestId("voice-transcript").first().innerText().catch(() => "")));
check("no page errors", !A.errs.length, A.errs);
await browser.close();
process.exit(fails ? 1 : 0);
