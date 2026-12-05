/**
 * Road trip trivia's questions (game-rules.ts › TriviaGame): ten a round, some about places the
 * players have really been (their marks: who's been where, who got there first, which state it's
 * in, how many states), the rest US road trivia and state capitals and nicknames.
 */
import type { TriviaQ } from "@/lib/game-rules";
import { STATE_NAMES } from "@/lib/state-names";
import { triviaFor } from "@/lib/state-facts";

/** [question, right answer, three wrong ones]. */
const ROAD: [string, string, string, string, string][] = [
  ["What's the longest interstate in the US?", "I-90", "I-80", "I-95", "I-10"],
  ["Route 66 ran from Chicago to where?", "Santa Monica", "San Diego", "Las Vegas", "Phoenix"],
  ["Which state borders only one other state?", "Maine", "Florida", "Washington", "Rhode Island"],
  ["What's the highest mountain in the US?", "Denali", "Mount Whitney", "Mount Rainier", "Pikes Peak"],
  ["Where's the lowest point in North America?", "Death Valley", "The Salton Sea", "New Orleans", "The Great Salt Lake"],
  ["Which was the first national park?", "Yellowstone", "Yosemite", "Grand Canyon", "Acadia"],
  ["What's the biggest state by area?", "Alaska", "Texas", "California", "Montana"],
  ["What's the smallest state by area?", "Rhode Island", "Delaware", "Connecticut", "New Jersey"],
  ["Which of these isn't a Four Corners state?", "Nevada", "Utah", "Colorado", "New Mexico"],
  ["Interstates with odd numbers mostly run…", "North and south", "East and west", "In loops around cities", "Along the coasts"],
  ["Mount Rushmore is in which state?", "South Dakota", "North Dakota", "Wyoming", "Montana"],
  ["The Gateway Arch is in which city?", "St. Louis", "Kansas City", "Chicago", "Omaha"],
  ["The Space Needle is in which city?", "Seattle", "Portland", "San Francisco", "Vancouver"],
  ["Which is the most visited national park?", "Great Smoky Mountains", "Grand Canyon", "Yellowstone", "Zion"],
  ["Hoover Dam sits on the line between Arizona and…", "Nevada", "California", "Utah", "New Mexico"],
  ["The Mississippi River starts at Lake Itasca in which state?", "Minnesota", "Wisconsin", "Iowa", "Missouri"],
  ["Which Great Lake is entirely in the US?", "Lake Michigan", "Lake Superior", "Lake Huron", "Lake Erie"],
  ["Crater Lake is in which state?", "Oregon", "Washington", "Idaho", "California"],
  ["Old Faithful is in which park?", "Yellowstone", "Yosemite", "Glacier", "Grand Teton"],
  ["I-95 runs from Florida all the way up to…", "Maine", "New York", "Vermont", "Massachusetts"],
  ["Which state has the most national parks?", "California", "Alaska", "Utah", "Colorado"],
  ["Which state capital can't be reached by road?", "Juneau", "Honolulu", "Helena", "Montpelier"],
  ["US 50 across Nevada is nicknamed…", "The Loneliest Road in America", "The Mother Road", "The Extraterrestrial Highway", "The Blue Highway"],
  ["Which state is the Land of 10,000 Lakes?", "Minnesota", "Michigan", "Wisconsin", "Maine"],
  ["Which state grows the most potatoes?", "Idaho", "Maine", "Washington", "North Dakota"],
  ["Which state has the longest coastline?", "Alaska", "Florida", "California", "Hawaii"],
  ["Which is the only state named after a president?", "Washington", "Lincoln", "Jefferson", "Madison"],
  ["Which state's flag isn't a rectangle?", "Ohio", "Texas", "Alaska", "Maryland"],
  ["Mammoth Cave is in which state?", "Kentucky", "Tennessee", "Missouri", "West Virginia"],
  ["Carlsbad Caverns is in which state?", "New Mexico", "Texas", "Arizona", "Colorado"],
  ["The Great Salt Lake is in which state?", "Utah", "Nevada", "Idaho", "Wyoming"],
  ["The Everglades are in which state?", "Florida", "Louisiana", "Georgia", "South Carolina"],
  ["Which state has the most people?", "California", "Texas", "Florida", "New York"],
  ["Which state has the fewest people?", "Wyoming", "Vermont", "Alaska", "North Dakota"],
  ["Graceland is in which city?", "Memphis", "Nashville", "Tupelo", "Jackson"],
  ["Arches National Park is in which state?", "Utah", "Arizona", "Colorado", "Nevada"],
  ["The Philly cheesesteak comes from which city?", "Philadelphia", "Pittsburgh", "Baltimore", "Newark"],
  ["Which city calls itself the Mile High City?", "Denver", "Salt Lake City", "Albuquerque", "Cheyenne"],
  ["The Golden Gate Bridge crosses into which city?", "San Francisco", "Oakland", "Sausalito", "San Jose"],
  ["Which state has a panhandle and the Everglades?", "Florida", "Oklahoma", "Texas", "Idaho"],
  ["Pikes Peak is in which state?", "Colorado", "Wyoming", "Montana", "Utah"],
  ["Which park is home to Half Dome?", "Yosemite", "Zion", "Grand Teton", "Sequoia"],
  ["The Blue Ridge Parkway runs through Virginia and…", "North Carolina", "Tennessee", "Kentucky", "West Virginia"],
  ["Which state is the Lone Star State?", "Texas", "Oklahoma", "Arizona", "New Mexico"],
  ["The Alamo is in which city?", "San Antonio", "Austin", "Houston", "El Paso"],
  ["Which city is home to the French Quarter?", "New Orleans", "Baton Rouge", "Mobile", "Biloxi"],
  ["Lake Tahoe sits on the line between California and…", "Nevada", "Oregon", "Arizona", "Idaho"],
  ["Which state is Devils Tower in?", "Wyoming", "South Dakota", "Montana", "Nebraska"],
  ["The Badlands National Park is in which state?", "South Dakota", "North Dakota", "Nebraska", "Montana"],
  ["Which river carved the Grand Canyon?", "The Colorado", "The Rio Grande", "The Snake", "The Green"],
];

const shuffle = <T,>(list: T[]) => {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;

/** Choices in a random order, and where the right one ended up. */
function ask(q: string, right: string, wrong: string[], about: TriviaQ["about"]): TriviaQ {
  const choices = shuffle([right, ...wrong]);
  return { q, choices, a: choices.indexOf(right), about };
}
/** Choices about people keep their order (names, then everyone). */
function askWho(q: string, choices: string[], right: string): TriviaQ {
  return { q, choices, a: choices.indexOf(right), about: "you" };
}

function roadQuestion(used: Set<string>): TriviaQ {
  for (let i = 0; i < 40; i++) {
    if (Math.random() < 0.35) {
      const st = pick(Object.keys(STATE_NAMES).filter((s) => s !== "DC" && s !== "PR"));
      const t = triviaFor(st);
      if (t && !used.has(t.q)) {
        used.add(t.q);
        // triviaFor gives three choices: one more wrong one keeps every question at four.
        const extra = shuffle(Object.keys(STATE_NAMES).filter((s) => s !== st && s !== "DC" && s !== "PR")).map((s) => triviaFor(s)).find((o) => o && !t.choices.includes(o.answer) && /capital/.test(o.q) === /capital/.test(t.q));
        return ask(t.q, t.answer, [...t.choices.filter((c) => c !== t.answer), ...(extra ? [extra.answer] : [])], "road");
      }
    }
    const [q, right, ...wrong] = pick(ROAD);
    if (used.has(q)) continue;
    used.add(q);
    return ask(q, right, wrong, "road");
  }
  const [q, right, ...wrong] = pick(ROAD);
  return ask(q, right, wrong, "road");
}

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
type Mark = { user_id: string; poi_id: string; name: string; state: string; day: string };

/** Ten questions for these people: up to five about where they've been, the rest road trivia. */
export async function makeTrivia(sql: Sql, people: { id: string; name: string }[]): Promise<TriviaQ[]> {
  const ids = people.map((p) => p.id);
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";
  const marks = await sql<Mark>`
    select user_id, poi_id, name, state, coalesce(visited_on, created_at::date)::text as day
    from marks where user_id = any(${ids}::text[]) and name <> ''
    order by random() limit 4000
  `.catch(() => [] as Mark[]);
  const places = new Map<string, { name: string; state: string; who: Map<string, string> }>();
  for (const m of marks) {
    const p = places.get(m.poi_id) ?? { name: m.name, state: m.state, who: new Map() };
    p.who.set(m.user_id, m.day);
    places.set(m.poi_id, p);
  }
  const all = [...places.values()].filter((p) => p.name.length <= 60);
  const mine: TriviaQ[] = [];
  const usedPlaces = new Set<string>();
  const fresh = (list: typeof all) => shuffle(list.filter((p) => !usedPlaces.has(p.name)));
  const makers: (() => TriviaQ | null)[] = [
    // Which state is it in?
    () => {
      const p = fresh(all.filter((x) => STATE_NAMES[x.state]))[0];
      if (!p) return null;
      usedPlaces.add(p.name);
      const wrong = shuffle(Object.keys(STATE_NAMES).filter((s) => s !== p.state && s !== "DC" && s !== "PR")).slice(0, 3).map((s) => STATE_NAMES[s]!);
      return ask(`${p.name}: which state is it in?`, STATE_NAMES[p.state]!, wrong, "you");
    },
    // Who's been there?
    () => {
      if (ids.length < 2) return null;
      const p = fresh(all.filter((x) => x.who.size === 1 || x.who.size === ids.length))[0];
      if (!p) return null;
      usedPlaces.add(p.name);
      const right = p.who.size === ids.length ? "@all" : `@${[...p.who.keys()][0]}`;
      return askWho(`Who's been to ${p.name}?`, [...ids.map((id) => `@${id}`), "@all"], right);
    },
    // Who got there first?
    () => {
      const p = fresh(all.filter((x) => x.who.size >= 2 && new Set(x.who.values()).size === x.who.size))[0];
      if (!p) return null;
      usedPlaces.add(p.name);
      const first = [...p.who.entries()].sort((a, b) => a[1].localeCompare(b[1]))[0]![0];
      return askWho(`Who got to ${p.name} first?`, [...p.who.keys()].map((id) => `@${id}`), `@${first}`);
    },
    // How many states?
    () => {
      const who = pick(ids);
      const n = new Set(marks.filter((m) => m.user_id === who && STATE_NAMES[m.state]).map((m) => m.state)).size;
      if (n < 2) return null;
      const near = shuffle([n - 3, n - 2, n - 1, n + 1, n + 2, n + 3, n + 5].filter((x) => x > 0 && x <= 52)).slice(0, 3);
      return ask(`How many states has ${name(who)} been to?`, String(n), near.map(String), "you");
    },
    // Which of these has someone been to?
    () => {
      if (ids.length < 2) return null;
      const who = pick(ids);
      const been = fresh(all.filter((x) => x.who.has(who)))[0];
      const not = fresh(all.filter((x) => !x.who.has(who) && x.name !== been?.name)).slice(0, 3);
      if (!been || not.length < 3) return null;
      usedPlaces.add(been.name);
      return ask(`Which of these has ${name(who)} been to?`, been.name, not.map((p) => p.name), "you");
    },
  ];
  for (let tries = 0; tries < 30 && mine.length < 5; tries++) {
    const q = pick(makers)();
    if (q && q.a >= 0 && !mine.some((m) => m.q === q.q)) mine.push(q);
  }
  // The rest from the road, then all ten mixed up.
  const used = new Set<string>();
  const road = Array.from({ length: 10 - mine.length }, () => roadQuestion(used));
  return shuffle([...mine, ...road]);
}
