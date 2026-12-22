// Sightings: every way Proof is gained or lost says so on the table, not only a Sighting.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const page = await browser.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(2500);
const out = await page.evaluate(async () => {
  const R = await import("/src/lib/sightings/rules.ts");
  const C = await import("/src/lib/sightings/cards.ts");
  const T = await import("/src/components/sightings/sightings-table.tsx");
  const decks = C.STARTERS.map((s) => s.cards);
  let g = R.newSightings(["a", "b"], [decks[0], decks[1]], 7);
  g = R.applySightings(g, 0, { t: "keep" }); g = R.applySightings(g, 1, { t: "keep" });
  // The next player's deck is empty: ending the turn makes them draw from nothing.
  const next = g.active === 0 ? 1 : 0;
  g.players[next].deck = [];
  const before = g.players[g.active].proof;
  const mover = g.active;
  g = R.applySightings(g, mover, { t: "end" });
  const ev = (g.last ?? []).find((e) => e.e === "proof");
  const who = (s) => (s === 0 ? "You" : "Ben");
  return {
    ev, gained: g.players[mover].proof - before,
    deckOut: ev ? T.eventText(ev, 0, who) : null,
    deckOutTheirs: ev ? T.eventText(ev, 1, (s) => (s === 1 ? "You" : "Ana")) : null,
    legend: T.eventText({ e: "proof", side: 1, n: 1, kind: "footprint", why: "scared off Mothman, a Legendary" }, 0, who),
    lost: T.eventText({ e: "proof", side: 0, n: -1, kind: "photo", why: "prowled into a Doctored Photo" }, 0, who),
    sighting: T.eventText({ e: "proof", side: 0, n: 1, kind: "photo", why: "sighting" }, 0, who),
  };
});
console.log(JSON.stringify(out, null, 1));
check("running out of cards gives the rival a Proof, with a reason", out.ev?.why === "deck out" && out.ev?.kind === "witness" && out.gained === 1, out.ev);
check("it's said on the table, with whose deck", out.deckOut === "Ben: +1 Proof (a Witness), your deck ran out" && out.deckOutTheirs === "You: +1 Proof (a Witness), Ana's deck ran out", [out.deckOut, out.deckOutTheirs]);
check("the rival's Legendary scare is said", out.legend === "Ben: +1 Proof (a Footprint), scared off Mothman, a Legendary", out.legend);
check("a loss is said", out.lost === "You: lose 1 Proof, prowled into a Doctored Photo", out.lost);
check("a Sighting's Proof isn't said twice", out.sighting === null);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
