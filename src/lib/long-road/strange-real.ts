/**
 * Strange events on a Long Road leg outside (claude/long-road-outdoors.md): real American oddities,
 * set off by real conditions where you are (the hour, the sky, the kind of place you've reached, how
 * you're getting around). Each card says what really happened, and the honest explanation where
 * there is one. Dates and places were checked against sources on 2026-12-19.
 *
 * The choice pays out in Hunt terms, not road money: look into it (a gallon of gas) for a page in
 * your field journal and maybe a front page; photograph it for a journal entry; or keep going.
 */
import type { HuntKind } from "@/lib/cryptids";
import type { Mode } from "@/lib/long-road/outdoor";

export type Conditions = { hour: number; kind: HuntKind | null; fog: boolean; storm: boolean; snow: boolean; windy: boolean; fullMoon: boolean; mode: Mode; miles: number };
export type RealStrange = { id: string; title: string; scene: string; card: string; when: (c: Conditions) => boolean };

const dusk = (h: number) => h >= 17 && h < 21;
const night = (h: number) => h >= 20 || h < 5;

export const REAL_STRANGE: RealStrange[] = [
  { id: "brown-mountain", title: "Lights on the ridge", scene: "Down along the far ridge, a light comes up, hangs there, and goes out. Then another.", card: "The Brown Mountain lights, North Carolina: reported for over a century. A 1922 government survey put most of them down to distant lights; people still drive out to watch.", when: (c) => c.kind === "high" && dusk(c.hour) },
  { id: "marfa", title: "Lights that pace you", scene: "Out on the flat, two pale lights drift along beside the road, then split apart.", card: "The Marfa lights, West Texas. Studies in the 2000s matched most of them to headlights on US 67, bent and blurred by the desert air.", when: (c) => c.mode === "car" && night(c.hour) && c.miles >= 3 },
  { id: "phoenix", title: "A V of lights", scene: "Five lights in a wide V, silent, sliding across the sky.", card: "The Phoenix Lights, March 13, 1997: seen by thousands. The V was later put down to a formation of military planes; the lights that hung over the city that night, to flares.", when: (c) => c.kind === "high" && c.hour >= 21 && !c.fog && !c.storm },
  { id: "kecksburg", title: "Something came down in the trees", scene: "A streak of fire, low over the treeline, and then nothing. Smoke, maybe.", card: "Kecksburg, Pennsylvania, December 9, 1965: a fireball seen across six states and Canada, and a crash reported in the woods. Most likely a meteor; nobody ever found anything.", when: (c) => c.kind === "woods" && (dusk(c.hour) || night(c.hour)) },
  { id: "flatwoods", title: "A tall shape on the hill", scene: "In the fog up the hill, something taller than a man. A face that glows.", card: "The Flatwoods Monster, West Virginia, September 12, 1952. Investigators since have pointed to a meteor and a barn owl in a tree.", when: (c) => c.fog },
  { id: "hopkinsville", title: "Little visitors", scene: "At the edge of the open grass, two small shapes, eyes shining, watching you.", card: "Kelly–Hopkinsville, Kentucky, August 21, 1955: a family said small creatures besieged their farmhouse all night. Owls are the usual explanation.", when: (c) => c.kind === "park" && night(c.hour) },
  { id: "bray-road", title: "Something upright on the roadside", scene: "In the moonlight by the road, a big dog. Then it stands up.", card: "The Beast of Bray Road, near Elkhorn, Wisconsin: sightings through the 1980s, made famous by a local reporter in 1991.", when: (c) => c.fullMoon && night(c.hour) },
  { id: "champ", title: "A neck out of the lake", scene: "Out on the flat water, something rises: a long neck and a small head. Then it's gone.", card: "Sandra Mansi's photo of Champ, Lake Champlain, July 5, 1977. The negative was lost; skeptics have suggested a floating log.", when: (c) => c.kind === "water" && !c.windy && c.hour >= 8 && c.hour < 18 },
  { id: "bell-witch", title: "A voice, and no one there", scene: "Between the stones, a woman's voice says your name. There's nobody here.", card: "The Bell Witch, Adams, Tennessee, around 1817 to 1821. The story comes from books written decades later; there are no records from the time.", when: (c) => c.kind === "graves" && night(c.hour) },
  { id: "centralia", title: "Smoke out of the ground", scene: "Steam rises from a crack at your feet. The ground is warm.", card: "Centralia, Pennsylvania: a coal fire has burned under the town since May 1962, and nearly everyone has moved away. That one's real.", when: (c) => c.kind === "ruins" },
  { id: "crybaby", title: "The crybaby bridge", scene: "Halfway across, you hear it: a baby crying, somewhere under the bridge.", card: "Crybaby bridges are folklore told all over the country, the same story pinned to a hundred different bridges.", when: (c) => c.kind === "bridge" && (dusk(c.hour) || night(c.hour)) },
  { id: "snow-prints", title: "Fresh prints, no animal", scene: "Prints in the new snow, deep and wide, walking off into the trees. Nothing made them that you can see.", card: "Snow keeps tracks: the Hunt's tracks show farther in it, and last into the next window.", when: (c) => c.snow },
  { id: "ball-lightning", title: "A ball of light", scene: "In the storm, a glowing ball rolls down the road, bounces once, and pops.", card: "Ball lightning: reported for centuries in thunderstorms, and still not fully explained by physicists.", when: (c) => c.storm },
  { id: "hitchhiker", title: "The vanishing hitchhiker", scene: "Someone by the road, thumb out. You look back and there's no one.", card: "The vanishing hitchhiker: the classic American road tale, told with a different town every time.", when: (c) => c.mode === "car" && c.miles >= 5 && (dusk(c.hour) || night(c.hour)) },
];

const SEEN = "road-strange-seen";
const JOURNAL = "road-strange-journal";
const read = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? "null") as T) ?? d;
  } catch {
    return d;
  }
};
/** One you haven't had today that fits right now, or null. At most one per stop. */
export function strangeFor(c: Conditions, day = new Date().toDateString()): RealStrange | null {
  const seen = read<Record<string, string>>(SEEN, {});
  return REAL_STRANGE.find((e) => seen[e.id] !== day && e.when(c)) ?? null;
}
export function markStrange(id: string, day = new Date().toDateString()) {
  try {
    localStorage.setItem(SEEN, JSON.stringify({ ...read<Record<string, string>>(SEEN, {}), [id]: day }));
  } catch {
    // Fine.
  }
}
export type JournalEntry = { id: string; at: number; how: "looked" | "photo" };
export const strangeJournal = (): JournalEntry[] => read<JournalEntry[]>(JOURNAL, []);
export function keepStrange(id: string, how: "looked" | "photo") {
  try {
    localStorage.setItem(JOURNAL, JSON.stringify([{ id, at: Date.now(), how }, ...strangeJournal()].slice(0, 60)));
  } catch {
    // Fine.
  }
}
