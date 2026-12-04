// Own-key Google sign-in: an existing account with that Gmail is reconnected; a new Gmail gets a new account.
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
const BASE = "http://localhost:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const stamp = Date.now().toString(36);
let googleHits = 0;
async function context() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  // Google's sign-in page: straight back to the app with a code.
  await ctx.route(/accounts\.google\.com/, (r) => {
    googleHits++;
    const u = new URL(r.request().url());
    check("goes straight to Google with our own client id and PKCE", u.searchParams.get("client_id") === "test-client" && u.searchParams.get("code_challenge") && u.searchParams.get("prompt") === "select_account", Object.fromEntries(u.searchParams));
    const back = new URL(u.searchParams.get("redirect_uri"));
    back.searchParams.set("code", "fake-code"); back.searchParams.set("state", u.searchParams.get("state"));
    return r.fulfill({ status: 302, headers: { location: back.href } });
  });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const me = (page) => page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user ?? null);
// 1. Someone already has an account (and data) with this Gmail.
const email = `lazar.${stamp}@gmail.com`;
const A = await context();
await A.page.goto(BASE + "/"); await A.page.waitForTimeout(3000);
await A.page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Lazar" }) }), email);
const before = await me(A.page);
const code = await A.page.evaluate(async () => (await (await import("/src/lib/friends.ts")).myFriendCode()).code);
await A.ctx.close();
// 2. Later, on a fresh phone, they sign in with Google (own key).
writeFileSync("tests/browser/.run/fake-google-user.json", JSON.stringify({ sub: `g-${stamp}-1`, email, name: "Lazar M" }));
const B = await context();
await B.page.goto(BASE + "/"); await B.page.waitForTimeout(3500);
const btns = await B.page.getByRole("button", { name: /^Continue with/ }).allInnerTexts();
check("sign-in offers Google, and no X", btns.some((t) => /Google/.test(t)) && !btns.some((t) => /\bX\b/.test(t)), btns);
await B.page.getByRole("button", { name: "Continue with Google" }).first().click();
await B.page.waitForTimeout(5000);
const after = await me(B.page);
check("signed in through Google", Boolean(after) && googleHits === 1, { after, googleHits, url: B.page.url() });
check("reconnected to their existing account (same user, same data)", after?.id === before?.id, [before?.id, after?.id]);
const code2 = await B.page.evaluate(async () => (await (await import("/src/lib/friends.ts")).myFriendCode()).code).catch(() => null);
check("their friend code is the same", code2 === code, [code, code2]);
await B.ctx.close();
// 3. The same Google account again: same user (now found by its Google id).
const C = await context();
await C.page.goto(BASE + "/"); await C.page.waitForTimeout(3500);
await C.page.getByRole("button", { name: "Continue with Google" }).first().click(); await C.page.waitForTimeout(5000);
check("signing in again: same account", (await me(C.page))?.id === before?.id);
await C.ctx.close();
// 4. A brand-new Gmail: a new account.
writeFileSync("tests/browser/.run/fake-google-user.json", JSON.stringify({ sub: `g-${stamp}-2`, email: `new.${stamp}@gmail.com`, name: "New Person" }));
const D = await context();
await D.page.goto(BASE + "/"); await D.page.waitForTimeout(3500);
await D.page.getByRole("button", { name: "Continue with Google" }).first().click(); await D.page.waitForTimeout(5000);
const fresh = await me(D.page);
check("a new Gmail gets its own new account", Boolean(fresh) && fresh.id !== before?.id && fresh.email === `new.${stamp}@gmail.com`, fresh);
check("no page errors", !A.errs.length && !B.errs.length && !D.errs.length, [...B.errs, ...D.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
