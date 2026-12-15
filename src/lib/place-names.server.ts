/**
 * The atlas's place names for the chat word games (src/lib/place-names.json, built by
 * scripts/build-place-names.mjs): the states, every city and town, and the counties. Server only:
 * the list is loaded the first time a word game needs it.
 */
import { STATE_NAMES } from "@/lib/state-names";

/** Letters only, with St./Ft./Mt. spelled out: the same as the build script's key. */
export function placeKey(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\bst\.? /g, "saint ")
    .replace(/\bft\.? /g, "fort ")
    .replace(/\bmt\.? /g, "mount ")
    .replace(/[^a-z]/g, "");
}

let job: Promise<{ byKey: Map<string, string>; list: string[] }> | null = null;
function load() {
  job ??= import("@/lib/place-names.json").then((mod) => {
    const list = mod.default;
    return { byKey: new Map(list.map((name) => [placeKey(name), name])), list };
  });
  return job;
}

/** The atlas's name for a place typed in, or null if it isn't one. */
export async function findPlace(text: string): Promise<string | null> {
  const key = placeKey(String(text ?? "").slice(0, 60));
  if (key.length < 2) return null;
  return (await load()).byKey.get(key) ?? null;
}

/** Which of these words are place names. */
export async function arePlaces(words: string[]): Promise<boolean[]> {
  const { byKey } = await load();
  return words.map((w) => byKey.has(placeKey(String(w ?? ""))));
}

/** A random place for Hangman: a state now and then, otherwise a city, town or county. */
export async function randomPlace(): Promise<{ text: string; cat: string }> {
  const states = Object.values(STATE_NAMES);
  if (Math.random() < 0.35) return { text: states[Math.floor(Math.random() * states.length)]!, cat: "A state" };
  const { list } = await load();
  for (let i = 0; i < 20; i++) {
    const name = list[Math.floor(Math.random() * list.length)]!;
    if (/^[A-Za-z .'-]{4,22}$/.test(name)) return { text: name, cat: "A place in the atlas" };
  }
  return { text: "Kalamazoo", cat: "A place in the atlas" };
}
