// SIGHTINGS: Your first game plays through under the real rules, the score is right after every step,
// and the new player wins. Run: npx tsx --tsconfig tsconfig.json tests/sightings-tutorial.mts < /dev/null
import { STEPS, matches, moveOf, rivalKeeps, tutorialGame } from "../src/lib/sightings/tutorial";
import { applySightings, type Side } from "../src/lib/sightings/rules";

let fails = 0;
const check = (label: string, ok: boolean, extra?: unknown) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${ok ? "" : " " + JSON.stringify(extra ?? "")}`);
};

let g = rivalKeeps(tutorialGame());
check("you go first, in the Cemetery, Park and Trailhead", g.active === 0 && g.haunts.join() === "graves,park,woods");
let stepNo = 0;
for (const step of STEPS) {
  stepNo++;
  if (step.kind === "say") continue;
  const plans = step.kind === "do" ? [step.plan] : step.plans;
  const side: Side = step.kind === "do" ? 0 : 1;
  for (const plan of plans) {
    let move;
    try {
      move = moveOf(g, side, plan);
      if (step.kind === "do") check(`step ${stepNo}: the table accepts it`, matches(g, side, move, plan));
      g = applySightings(g, side, move);
    } catch (err) {
      check(`step ${stepNo}: ${JSON.stringify(plan)}`, false, String(err));
      process.exit(1);
    }
  }
  if (step.proof) check(`step ${stepNo}: Proof ${step.proof.join("–")}`, g.players[0].proof === step.proof[0] && g.players[1].proof === step.proof[1], [g.players[0].proof, g.players[1].proof]);
}
check("the game is over and you won", g.phase === "over" && g.winner === 0, { phase: g.phase, winner: g.winner });
check("…with 5 Proof", g.players[0].proof === 5);
check("…on your own turn", g.active === 0);
// Wrong moves are refused by the step (any other card, slot or target).
{
  const h = rivalKeeps(tutorialGame());
  const h2 = applySightings(h, 0, { t: "keep" });
  const curds = h2.players[0].hand.find((x) => x.card === "cheese-curds")!;
  const hound = h2.players[0].hand.find((x) => x.card === "grave-hound")!;
  check("a different card than asked doesn't match", !matches(h2, 0, { t: "play", uid: hound.uid }, { t: "play", card: "cheese-curds" }));
  check("the asked card does", matches(h2, 0, { t: "play", uid: curds.uid }, { t: "play", card: "cheese-curds" }));
  check("the right card in the wrong slot doesn't", !matches(h2, 0, { t: "lure", uid: hound.uid, slot: 1 }, { t: "lure", card: "grave-hound", slot: 0 }));
}
process.exit(fails ? 1 : 0);
