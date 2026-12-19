// SIGHTINGS against the computer: the game runs on this device (rules.ts and ai.ts), kept in
// localStorage so it can be picked up later, with a win record per opponent.
import { reportFor } from "@/lib/sightings/report";
import { applyTwist } from "@/lib/sightings/campaign";
import { STARTERS } from "@/lib/sightings/cards";
import { RIVAL_DECKS } from "@/lib/sightings/rival-decks";
import { AI_LEVELS, type AiLevel } from "@/lib/sightings/ai";
import { newSightings, type Sightings } from "@/lib/sightings/rules";

export const SOLO_YOU = "you";
export const SOLO_AI = "computer";

export type SoloSetup = { level: AiLevel; myDeck: string[]; myDeckName: string; aiDeck: string[]; aiDeckName: string; fastDraw?: boolean; caught?: string[]; place?: { kind: import("@/lib/cryptids").HuntKind; name: string } | null; stop?: string; twist?: import("@/lib/sightings/campaign").Twist; /** An encounter on the Long Road: no packs or record, and the road hears the result. */ road?: boolean; /** A game for stakes (wagers.ts): the regular's moves come from this seed, and the server settles it. */ wager?: { id: string; seed: number; rival: string } };
export type SoloSave = SoloSetup & { v: 1; game: Sightings; started: number };

const SAVE = "sightings-solo";
const RECORD = "sightings-solo-record";
const TUTORIAL = "sightings-tutorial-done";

export const aiName = (level: AiLevel) => AI_LEVELS.find((l) => l.id === level)?.name ?? "The computer";

/** The computer's deck: the starter you're not using, unless you asked for one. */
export function pickAiDeck(myDeckName: string, choice: string): { cards: string[]; name: string } {
  if (choice !== "any") {
    const s = STARTERS.find((x) => x.id === choice) ?? RIVAL_DECKS.find((x) => x.id === choice);
    if (s) return { cards: s.cards, name: s.name };
  }
  const notMine = STARTERS.filter((x) => x.name !== myDeckName);
  const s = notMine[Math.floor(Math.random() * notMine.length)] ?? STARTERS[0]!;
  return { cards: s.cards, name: s.name };
}

export function newSolo(setup: SoloSetup): SoloSave {
  let game = newSightings([SOLO_YOU, SOLO_AI], [setup.myDeck, setup.aiDeck], (Math.random() * 2 ** 31) >>> 0, undefined, { fastDraw: !!setup.fastDraw, caught: [setup.caught ?? null, null], report: setup.twist ? undefined : (({ week, sky }) => ({ week, sky }))(reportFor()) });
  if (setup.twist) game = applyTwist(game, setup.twist);
  else if (setup.place) {
    // Where you are becomes the middle Haunt (unless it's already on the table).
    if (!game.haunts.includes(setup.place.kind)) game.haunts[1] = setup.place.kind;
    game.place = { slot: game.haunts.indexOf(setup.place.kind), name: setup.place.name };
  }
  return { ...setup, v: 1, game, started: Date.now() };
}

export function loadSolo(): SoloSave | null {
  try {
    const raw = localStorage.getItem(SAVE);
    if (!raw) return null;
    const s = JSON.parse(raw) as SoloSave;
    return s?.v === 1 && s.game?.k === "sightings" ? s : null;
  } catch {
    return null;
  }
}
export function saveSolo(s: SoloSave | null) {
  try {
    if (s) localStorage.setItem(SAVE, JSON.stringify(s));
    else localStorage.removeItem(SAVE);
  } catch {
    /* fine: it just won't resume */
  }
}

export type SoloRecord = Partial<Record<AiLevel, { won: number; lost: number }>>;
export function soloRecord(): SoloRecord {
  try {
    return JSON.parse(localStorage.getItem(RECORD) || "{}") as SoloRecord;
  } catch {
    return {};
  }
}
export function recordResult(level: AiLevel, won: boolean) {
  const r = soloRecord();
  const cur = r[level] ?? { won: 0, lost: 0 };
  r[level] = won ? { ...cur, won: cur.won + 1 } : { ...cur, lost: cur.lost + 1 };
  try {
    localStorage.setItem(RECORD, JSON.stringify(r));
  } catch {
    /* fine */
  }
}

export function tutorialDone(): boolean {
  try {
    return localStorage.getItem(TUTORIAL) === "1";
  } catch {
    return false;
  }
}
export function markTutorialDone() {
  try {
    localStorage.setItem(TUTORIAL, "1");
  } catch {
    /* fine */
  }
}

// Fast draw against the computer (2 cards a turn): remembered on this phone.
const FAST = "sightings-fast-draw";
export function loadFastDraw(): boolean {
  try {
    return localStorage.getItem(FAST) === "1";
  } catch {
    return false;
  }
}
export function saveFastDraw(on: boolean) {
  try {
    localStorage.setItem(FAST, on ? "1" : "0");
  } catch {
    /* just this visit */
  }
}
