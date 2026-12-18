// SIGHTINGS balance check: many games between the Park Ranger and itself, with decks drawn at random
// from the whole set. For each card: how often the deck holding it won. Cards far from 50% are the
// ones to look at. Run after every wave:
//   npx tsx --tsconfig tsconfig.json tests/sightings-balance.mts [games] < /dev/null
import { aiTurn } from "../src/lib/sightings/ai";
import { CARDS, type CryptidCard } from "../src/lib/sightings/cards";
import { applySightings, newSightings } from "../src/lib/sightings/rules";

const GAMES = Number(process.argv[2] ?? 3000);
let seed = 20261217;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const cryptids = CARDS.filter((c): c is CryptidCard => c.type === "cryptid");
const others = CARDS.filter((c) => c.type !== "cryptid");
const deck = () => {
  const out: string[] = [];
  while (out.length < 20) {
    const c = cryptids[Math.floor(rand() * cryptids.length)]!;
    if (out.filter((x) => x === c.id).length < (c.rarity === "legendary" || c.rarity === "sacred" ? 1 : 2)) out.push(c.id);
  }
  while (out.length < 30) {
    const c = others[Math.floor(rand() * others.length)]!;
    if (out.filter((x) => x === c.id).length < 2) out.push(c.id);
  }
  return out;
};
const seen = new Map<string, { games: number; wins: number }>();
const tier = new Map<string, { games: number; wins: number }>();
const t0 = Date.now();
let done = 0;
for (let n = 0; n < GAMES; n++) {
  const decks = [deck(), deck()] as const;
  let g = newSightings(["a", "b"], [decks[0], decks[1]], 1 + n);
  g = applySightings(g, 0, { t: "keep" });
  g = applySightings(g, 1, { t: "keep" });
  for (let t = 0; t < 160 && g.phase !== "over"; t++) g = aiTurn(g, g.active, "ranger", rand);
  if (g.phase !== "over" || g.winner === null) continue;
  done++;
  for (const side of [0, 1] as const) {
    const won = g.winner === side ? 1 : 0;
    for (const id of new Set(decks[side])) {
      const r = seen.get(id) ?? { games: 0, wins: 0 };
      r.games++;
      r.wins += won;
      seen.set(id, r);
      const tr = CARDS.find((c) => c.id === id)!.rarity;
      const q = tier.get(tr) ?? { games: 0, wins: 0 };
      q.games++;
      q.wins += won;
      tier.set(tr, q);
    }
  }
}
const pct = (r: { games: number; wins: number }) => (100 * r.wins) / r.games;
console.log(`${done} games in ${Math.round((Date.now() - t0) / 1000)} s`);
console.log("by tier:", [...tier].map(([t, r]) => `${t} ${pct(r).toFixed(1)}%`).join(", "));
const rows = [...seen].filter(([, r]) => r.games >= 60).map(([id, r]) => ({ id, ...r, p: pct(r) })).sort((a, b) => b.p - a.p);
const show = (r: (typeof rows)[number]) => {
  const c = CARDS.find((x) => x.id === r.id)!;
  const stats = c.type === "cryptid" ? `${c.cost}: ${c.power}/${c.grit} ${c.ability ?? ""}${c.perk ? " +" + c.perk : ""}` : c.type;
  return `${r.p.toFixed(1)}%  ${c.name} (${c.rarity}, ${stats}) n=${r.games}`;
};
console.log("\nstrongest:\n" + rows.slice(0, 20).map(show).join("\n"));
console.log("\nweakest:\n" + rows.slice(-15).map(show).join("\n"));
const kit = rows.filter((r) => CARDS.find((c) => c.id === r.id)!.type !== "cryptid");
console.log("\nGear, Weather, Hoaxes, Bait:\n" + kit.map(show).join("\n"));
const field = rows.filter((r) => { const c = CARDS.find((x) => x.id === r.id)!; return c.type === "cryptid" && !!c.of; });
console.log("\nWeather and season variants:\n" + field.map(show).join("\n"));
