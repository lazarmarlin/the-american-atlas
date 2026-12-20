// Sightings on your own: Your first game played start to finish through the screen, a game against
// the computer (and coming back to it), hints (and turning them off), and the table helper for printed
// cards.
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
  return { page, errs, ctx };
}
const A = await person("ana");
const p = A.page;
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Map/ }).click().catch(() => {}); await p.waitForTimeout(1500);
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await p.getByRole("button", { name: "Cryptid Hunt" }).click(); await p.waitForTimeout(4000);
await p.getByRole("button", { name: "Open the hunt card" }).click({ timeout: 2500 }).catch(() => {}); await p.getByRole("button", { name: "Sightings cards" }).click(); await p.getByTestId("sg-play").waitFor({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(800);
check("the Cards screen opens on Play", (await p.getByTestId("sg-play").count()) === 1);
check("Your first game says Start here", /Start here/.test(await p.getByTestId("sg-first-game").textContent()));
await p.screenshot({ path: "tests/browser/.run/sc/sg-play.png" });

// ---------------------------------------------------------------- 1. Your first game, through the screen
const STEPS = await p.evaluate(async () => (await import("/src/lib/sightings/tutorial.ts")).STEPS);
const NAMES = await p.evaluate(async () => Object.fromEntries((await import("/src/lib/sightings/cards.ts")).CARDS.map((c) => [c.id, c.name])));
await p.getByTestId("sg-start-tutorial").click(); await p.waitForTimeout(1200);
const coachText = async () => ((await p.getByTestId("sg-coach").first().textContent().catch(() => "")) ?? "");
const tapHand = async (id) => { await p.getByTestId("sg-hand").getByRole("button", { name: NAMES[id], exact: true }).first().click(); await p.waitForTimeout(250); };
const action = async (label) => { await p.getByTestId("sg-actions").getByRole("button", { name: new RegExp("^" + label) }).click(); await p.waitForTimeout(250); };
const slot = async (mine, n) => { await p.getByTestId(`sg-slot-${mine ? "me" : "them"}-${n}`).click(); await p.waitForTimeout(300); };
let shots = 0;
let wrongTried = false;
for (let i = 0; i < STEPS.length; i++) {
  const step = STEPS[i];
  if (step.kind === "say") {
    await p.getByTestId("sg-coach-next").click(); await p.waitForTimeout(350);
    continue;
  }
  if (step.kind === "rival") {
    // Wait for Ranger Moss to finish (the next step's words appear).
    const next = STEPS[i + 1];
    for (let k = 0; k < 30; k++) { await p.waitForTimeout(500); if (next && (await coachText()).includes(next.text.slice(0, 30))) break; }
    continue;
  }
  const plan = step.plan;
  if (!wrongTried && plan.t === "play" && plan.card === "cheese-curds") {
    // A wrong move first: the coach says no and nothing happens.
    wrongTried = true;
    await tapHand("guy-in-a-suit"); await action("Spread as a Rumor"); await slot(true, 1);
    check("the first game refuses a move it didn't ask for", /Not that one/.test(await coachText()) && (await p.getByTestId("sg-slot-me-1").getAttribute("data-kind")) === "empty", await coachText());
  }
  if (plan.t === "keep") await p.getByRole("button", { name: "Keep", exact: true }).click();
  else if (plan.t === "end") await p.getByTestId("sg-end").click();
  else if (plan.t === "lure") { await tapHand(plan.card); await action("Lure it"); await slot(true, plan.slot); }
  else if (plan.t === "rumor") { await tapHand(plan.card); await action("Spread as a Rumor"); await slot(true, plan.slot); }
  else if (plan.t === "play") { await tapHand(plan.card); await action(NAMES[plan.card] === "Cheese Curds" ? "Set out the bait" : "Play it"); if (plan.target) await slot(plan.target.mine, plan.target.slot); }
  else if (plan.t === "prowl") { await slot(true, plan.slot); await action("Prowl"); }
  await p.waitForTimeout(700);
  if (shots < 2 && (plan.t === "lure" || plan.t === "prowl")) await p.screenshot({ path: `tests/browser/.run/sc/sg-tutorial-${++shots}.png` });
  if (step.proof) {
    const mine = Number(await p.locator("[data-proof]").last().getAttribute("data-proof"));
    if (step.proof[0] < 5) check(`first game, step ${i + 1}: Proof ${step.proof[0]}`, mine === step.proof[0], { mine, text: await coachText() });
  }
}
await p.waitForTimeout(1200);
check("…and you win your first game", /You win/.test((await p.getByTestId("sg-over").textContent().catch(() => "")) ?? ""));
check("…with what to do next", (await p.getByTestId("sg-tutorial-done").count()) === 1);
await p.screenshot({ path: "tests/browser/.run/sc/sg-tutorial-won.png" });
await p.getByTestId("sg-exit").click(); await p.waitForTimeout(800);
check("the first game shows as done", /Done/.test(await p.getByTestId("sg-first-game").textContent()));

// ---------------------------------------------------------------- 2. Against the computer, with hints
await p.getByRole("radio", { name: /Junior Ranger/ }).click();
await p.getByTestId("sg-start-solo").click(); await p.waitForTimeout(1500);
check("a game against the computer opens on your opening hand", (await p.getByTestId("sg-opening").count()) === 1);
check("…with a hint about the hand, behind a ?", (await p.getByTestId("sg-hint-button").count()) === 1 && (await p.getByTestId("sg-hint").count()) === 0, await p.getByTestId("sg-opening").textContent());
await p.getByTestId("sg-hint-button").click(); await p.waitForTimeout(300);
check("…tap it and the hint opens", /cheap cryptid|Keep it|Redraw/.test((await p.getByTestId("sg-hint").textContent()) ?? ""));
await p.getByRole("button", { name: "Keep", exact: true }).click(); await p.waitForTimeout(2500);
// Play a few turns: end yours, the computer plays its own.
let computerPlayed = false;
let sawHint = false;
for (let t = 0; t < 6; t++) {
  for (let k = 0; k < 30 && !(await p.getByTestId("sg-end").count()); k++) await p.waitForTimeout(500);
  if (!(await p.getByTestId("sg-end").count())) break;
  if (await p.getByTestId("sg-hint-button").count()) {
    sawHint = true;
    if (!(await p.getByTestId("sg-hint").count())) await p.getByTestId("sg-hint-button").click();
    await p.waitForTimeout(300);
  }
  if (t === 1) await p.screenshot({ path: "tests/browser/.run/sc/sg-solo-hint.png" });
  await p.screenshot({ path: `tests/browser/.run/sc/sg-solo-${t}.png` });
  // Lure the first cryptid the hint suggests, then end the turn (discarding down to 7 if asked).
  const tip = (await p.getByTestId("sg-hint").textContent().catch(() => "")) ?? "";
  const lure = tip.match(/Lure (.+?) into the (.+?)\./);
  if (lure) {
    await p.getByTestId("sg-hand").getByRole("button", { name: lure[1], exact: true }).first().click().catch(() => {});
    await p.getByTestId("sg-actions").getByRole("button", { name: /^Lure it/ }).click({ timeout: 3000 }).catch(() => {});
    const empty = await Promise.all([0, 1, 2].map((i) => p.getByTestId(`sg-slot-me-${i}`).getAttribute("data-kind")));
    const at = empty.indexOf("empty");
    if (at >= 0) await p.getByTestId(`sg-slot-me-${at}`).click().catch(() => {});
    await p.waitForTimeout(500);
  }
  await p.getByTestId("sg-end").click({ timeout: 8000 }); await p.waitForTimeout(600);
  const extra = (await p.getByText(/Tap (\d+) cards? in your hand to discard/).textContent().catch(() => null)) ?? null;
  if (extra) {
    const n = Number(extra.match(/Tap (\d+)/)[1]);
    for (let k = 0; k < n; k++) await p.getByTestId("sg-hand").getByRole("button").nth(k).click();
    await p.getByRole("button", { name: "Discard and end turn" }).click(); await p.waitForTimeout(600);
  }
  const kinds = await Promise.all([0, 1, 2].map((i) => p.getByTestId(`sg-slot-them-${i}`).getAttribute("data-kind")));
  if (kinds.some((k) => k !== "empty")) computerPlayed = true;
}
check("the computer takes its turns and plays cards", computerPlayed);
check("hints show on your turn", sawHint);
// Leave and come back.
await p.getByRole("button", { name: "Leave the table" }).click(); await p.waitForTimeout(800);
check("a game in progress can be carried on", (await p.getByTestId("sg-resume").count()) === 1);
await p.getByTestId("sg-resume-go").click(); await p.waitForTimeout(1500);
check("…and it comes back as it was", (await p.getByTestId("sg-table").count()) === 1 && (await p.getByTestId("sg-clock").count()) === 1);
for (let k = 0; k < 30 && !(await p.getByTestId("sg-hint-button").count()); k++) await p.waitForTimeout(500);
if (await p.getByTestId("sg-hint-button").count()) {
  if (!(await p.getByTestId("sg-hint").count())) await p.getByTestId("sg-hint-button").click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: "/tmp/hint-open.png" });
  await p.getByTestId("sg-hints-off").click(); await p.waitForTimeout(400);
  check("Turn off hints hides them, ? and all", (await p.getByTestId("sg-hint").count()) === 0 && (await p.getByTestId("sg-hint-button").count()) === 0);
}
await p.getByRole("button", { name: "Leave the table" }).click(); await p.waitForTimeout(800);
check("…and the setting shows off", !(await p.getByTestId("sg-hints-toggle").isChecked()));
await p.getByTestId("sg-hints-toggle").check(); await p.waitForTimeout(300);
check("…and turns back on", await p.getByTestId("sg-hints-toggle").isChecked());
await p.getByRole("button", { name: "Give up" }).click(); await p.waitForTimeout(400);
check("giving up clears it", (await p.getByTestId("sg-resume").count()) === 0);

// ---------------------------------------------------------------- 3. The table helper (printed cards)
await p.getByTestId("sg-open-companion").click(); await p.waitForTimeout(800);
check("the table helper asks who's playing and the Haunts", (await p.getByTestId("sg-companion-setup").count()) === 1);
const names = p.getByTestId("sg-companion-setup").getByRole("textbox");
await names.nth(0).fill("Ana"); await names.nth(1).fill("Ben");
await p.getByLabel("Haunt 1").selectOption("graves");
await p.getByLabel("Haunt 2").selectOption("park");
await p.getByLabel("Haunt 3").selectOption("woods");
await p.getByTestId("sg-comp-start").click(); await p.waitForTimeout(600);
check("it starts on the first player's turn, at Day, with 1 Lure", /Ana's turn/.test(await p.getByTestId("sg-comp-turn").textContent()) && (await p.getByTestId("sg-comp-lure-0").textContent()) === "1");
// Ana puts a Black Dog in the Cemetery: its home (+1). Day isn't its hour.
await p.getByTestId("sg-comp-slot-0-0").click(); await p.waitForTimeout(300);
await p.getByTestId("sg-comp-search").fill("Black Dog");
await p.getByTestId("sg-comp-editor").getByRole("button", { name: /^Black Dog\s*3 Power/ }).click(); await p.waitForTimeout(300);
check("a cryptid in a slot shows its Power with Fit (3 +1 Cemetery = 4)", (await p.getByTestId("sg-comp-slot-0-0").getByTestId("sg-comp-power").textContent()) === "4");
await p.getByTestId("sg-comp-spend-0").click();
check("spending Lure counts down", (await p.getByTestId("sg-comp-lure-0").textContent()) === "0");
await p.getByTestId("sg-comp-next").click(); await p.getByTestId("sg-comp-next").click(); await p.waitForTimeout(300);
check("two turns on: Night, Ana again with 2 Lure", /Ana's turn/.test(await p.getByTestId("sg-comp-turn").textContent()) && (await p.getByTestId("sg-comp-lure-0").textContent()) === "2");
check("…and the Black Dog fits the hour now too: 5", (await p.getByTestId("sg-comp-slot-0-0").getByTestId("sg-comp-power").textContent()) === "5");
await p.getByTestId("sg-comp-slot-0-0").click(); await p.waitForTimeout(300);
await p.getByTestId("sg-comp-wound").click(); await p.waitForTimeout(200);
check("Wounds are kept on the cryptid", (await p.getByTestId("sg-comp-wounds").textContent()) === "1");
await p.getByRole("button", { name: "Close" }).click(); await p.waitForTimeout(300);
await p.screenshot({ path: "tests/browser/.run/sc/sg-companion.png" });
for (let i = 0; i < 5; i++) await p.getByTestId("sg-comp-proof-0").click();
check("5 Proof: a winner", /Ana wins/.test(await p.getByTestId("sg-comp-turn").textContent()));
check("no page errors", !A.errs.length, A.errs);
await browser.close();
process.exit(fails ? 1 : 0);
