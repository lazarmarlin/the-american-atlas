import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x));
const ctx = await browser.newContext();
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage();
const ev = (fn, arg) => page.evaluate(fn, arg);
const signup = async (tag) => {
  await page.goto(BASE + "/");
  await ev(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("@")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
};
const call = (mod, fn, data) => ev(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const S = "/src/lib/account-settings.ts";
// Existing user from before account settings: local choices, no owner yet.
await page.goto(BASE + "/");
await ev(() => { localStorage.setItem("trak-settings", JSON.stringify({ countyColor: "#e2b15a", trackTravel: true })); localStorage.removeItem("atlas.settings-owner"); });
await signup("first");
let srv = (await call(S, "loadAccountSettings")).ok;
check("pre-existing local choices uploaded for first account", srv.countyColor === "#e2b15a", srv);
check("tracking not uploaded", !("trackTravel" in srv), srv);
await ev(async () => { const m = await import("/src/lib/atlas-settings.ts"); m.useSettings.getState().setTownColor("#9ed68a"); m.useSettings.getState().setTrackTravel(false); });
await page.waitForTimeout(1500);
srv = (await call(S, "loadAccountSettings")).ok;
check("change saved to account", srv.townColor === "#9ed68a", srv);
const ownerA = await ev(() => localStorage.getItem("atlas.settings-owner"));
check("owner recorded", !!ownerA);
// Second account on the same device.
await ev(() => fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
await signup("second");
srv = (await call(S, "loadAccountSettings")).ok;
check("second account gets nothing copied", Object.keys(srv).length === 0 || (srv.countyColor !== "#e2b15a" && srv.townColor !== "#9ed68a"), srv);
const local = await ev(() => JSON.parse(localStorage.getItem("trak-settings")));
check("device back to defaults for second account", local.countyColor === "#e23d2b" && local.townColor === "#c4a484", local);
await ev(async () => { const m = await import("/src/lib/atlas-settings.ts"); m.useSettings.getState().setCountyColor("#3d7ab5"); });
await page.waitForTimeout(1500);
srv = (await call(S, "loadAccountSettings")).ok;
check("second account's own change saved", srv.countyColor === "#3d7ab5", srv);
// Back to the first account: its own choices come back.
await ev(() => fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
await page.goto(BASE + "/");
await ev(async (email) => fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9" }) }), `first-${stamp}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
const back = await ev(() => JSON.parse(localStorage.getItem("trak-settings")));
check("first account's choices restored", back.countyColor === "#e2b15a" && back.townColor === "#9ed68a", back);

// Live trail per device: friend second -> first
const L = "/src/lib/live-share.ts", F = "/src/lib/friends.ts";
const ctx2 = await browser.newContext(); const p2 = await ctx2.newPage(); await p2.goto(BASE + "/");
await p2.evaluate(async (email) => fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9" }) }), `second-${stamp}@test.dev`);
await p2.goto(BASE + "/"); await p2.waitForTimeout(2000);
const call2 = (mod, fn, data) => p2.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const code = (await call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await call2(F, "acceptFriend", { code });
const secondId = (await call(F, "listFriends")).ok[0].id; const firstId = (await call2(F, "listFriends")).ok[0].id;
await call(L, "setLiveViewers", [secondId]);
const now = Date.now();
check("phone pushes", (await call(L, "pushLiveTrail", { points: [[43, -89, now - 9000], [43.01, -89, now]], deviceId: "phoneaaaa1" })).ok?.ok);
await call(L, "clearLiveTrail", { deviceId: "tabletbbb2" });
check("other device stopping keeps the phone's trail", (await call2(L, "pullLiveTrail", firstId)).ok?.length === 2);
await call(L, "clearLiveTrail", { deviceId: "phoneaaaa1" });
check("phone stopping clears it", (await call2(L, "pullLiveTrail", firstId)).ok?.length === 0);
check("old builds (bare points) still push", (await call(L, "pushLiveTrail", [[43, -89, now - 9000], [43.01, -89, now]])).ok?.ok);
await browser.close();
