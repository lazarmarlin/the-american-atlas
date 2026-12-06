/**
 * Mad Libs: the templates and how they're read. A template is plain text with
 * blanks in braces: {adjective}, {plural noun}. A blank can be named so a
 * word comes back later: {a friend's name#f} asks once, then {#f} repeats it.
 * The game itself (whose turn, hidden words) is in game-rules.ts.
 */
import { TALES_A } from "@/lib/madlibs-tales-a";
import { TALES_B } from "@/lib/madlibs-tales-b";
import { TALES_C } from "@/lib/madlibs-tales-c";
import { TALES_D } from "@/lib/madlibs-tales-d";

export type Tale = { t: string; c: TaleCat; s: string };

export const TALE_CATS = [
  { id: "road", name: "Road trip" },
  { id: "stops", name: "Gas & snacks" },
  { id: "food", name: "Diners & food" },
  { id: "stay", name: "Motels & camping" },
  { id: "outdoors", name: "Parks & outdoors" },
  { id: "weird", name: "Roadside weird" },
  { id: "towns", name: "Small towns & cities" },
  { id: "spooky", name: "Cryptids & spooky" },
  { id: "car", name: "Car trouble" },
  { id: "family", name: "Family & friends" },
  { id: "write", name: "Postcards & notes" },
  { id: "news", name: "News & ads" },
  { id: "tales", name: "Tall tales" },
  { id: "space", name: "Space & sci-fi" },
  { id: "everyday", name: "Everyday" },
] as const;
export type TaleCat = (typeof TALE_CATS)[number]["id"];

export const TALES: Tale[] = [...TALES_A, ...TALES_B, ...TALES_C, ...TALES_D];

/** One piece of a template: plain text, a blank to fill (with what to ask), or a named word again. */
export type TalePart = { text: string } | { ask: string; key?: string } | { again: string };

const BLANK = /\{([^}#]*)(?:#(\w+))?\}/g;

export function taleParts(s: string): TalePart[] {
  const out: TalePart[] = [];
  let at = 0;
  for (const m of s.matchAll(BLANK)) {
    if (m.index! > at) out.push({ text: s.slice(at, m.index) });
    const ask = m[1]!.trim();
    const key = m[2];
    out.push(ask ? (key ? { ask, key } : { ask }) : { again: key ?? "" });
    at = m.index! + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

/** What a tale asks for, in order (repeats aren't asked again). */
export function taleBlanks(s: string): string[] {
  return taleParts(s).flatMap((p) => ("ask" in p ? [p.ask] : []));
}

/**
 * The finished story in pieces: even ones are the tale's own words, odd ones the words put in
 * (so they can be shown picked out). Blanks not filled yet read "____".
 */
export function taleSegments(s: string, words: (string | null)[]): string[] {
  const out: string[] = [""];
  const named = new Map<string, string>();
  let n = 0;
  for (const p of taleParts(s)) {
    if ("text" in p) out[out.length - 1] += p.text;
    else {
      const word = "ask" in p ? words[n++] || "____" : named.get(p.again) ?? "____";
      if ("ask" in p && p.key) named.set(p.key, word);
      out.push(word, "");
    }
  }
  return out;
}

/** "an adjective" / "a plural noun" … from "adjective": how a blank is asked for. */
export function askFor(ask: string) {
  if (/^(a|an|the|your|someone|something|somewhere)\b/i.test(ask) || /'s\b/.test(ask)) return ask.charAt(0).toUpperCase() + ask.slice(1);
  const plural = /^(plural|\d|some)\b/i.test(ask) || /s$/i.test(ask.split(" ").pop() ?? "");
  const word = plural ? ask : /^[aeiou]/i.test(ask) ? `an ${ask}` : `a ${ask}`;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** A little help with the trickier kinds of word. */
export function askHint(ask: string): string | null {
  const a = ask.toLowerCase();
  if (a.startsWith("adjective")) return "Describes something: fuzzy, enormous, suspicious";
  if (a.startsWith("adverb")) return "How something's done, usually ending in -ly: loudly, sadly";
  if (a.includes("ending in -ing")) return "An action word ending in -ing: juggling, sneezing";
  if (a.includes("past tense")) return "Something that already happened: tripped, yelled";
  if (a.startsWith("verb")) return "An action word: run, wiggle, shout";
  if (a.startsWith("plural noun")) return "More than one thing: pickles, raccoons";
  if (a.startsWith("noun")) return "A person, place or thing: lamp, banjo, lighthouse";
  if (a.startsWith("exclamation")) return "Something you'd shout: Yikes! Holy moly!";
  if (a.includes("body part")) return "Elbow, eyebrow, big toe…";
  if (a.includes("number")) return "Any number at all";
  return null;
}

/** Tales in a category (or all), shuffled by a seed, for picking from. */
export function talesIn(cat: TaleCat | "all") {
  return TALES.map((tale, i) => ({ tale, i })).filter(({ tale }) => cat === "all" || tale.c === cat);
}
