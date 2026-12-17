/**
 * Explorer mode: ghost towns, ruins, lost landmarks and old rail lines (scripts/build-explorer.mjs),
 * and what's known of each: whether you can go there (and why we think so), when it was founded and
 * emptied, its population over the years, a picture, whether it was a mining town or is underwater.
 * Access first, always: a lot of what's abandoned is somebody's property, or unsafe, or both.
 */
/** Abandoned buildings: from OpenStreetMap (scripts/build-derelict.mjs), topped up live an area at a time (explorer-osm.ts). */
export const DERELICT = "derelict";
/** The kinds shipped with the app (public/atlas). */
export const EXPLORER_KINDS = ["ghost", "ruins", "lost", "railtrail", DERELICT] as const;
export const isExplorerKind = (category: string) => (EXPLORER_KINDS as readonly string[]).includes(category);

export type Access = "public" | "tours" | "road" | "private" | "gone" | "check";
export const ACCESS: Record<Access, { label: string; color: string; line: string }> = {
  public: { label: "Public", color: "#4fae7a", line: "Open to visit." },
  tours: { label: "Tours only", color: "#3d8fd4", line: "On set days, or by tour." },
  road: { label: "View from the road", color: "#e0a640", line: "Look, don't go in." },
  private: { label: "Private", color: "#e8705f", line: "Ask first. Don't go in without permission." },
  gone: { label: "Gone", color: "#9b8fb0", line: "Stand where it stood." },
  check: { label: "Check access", color: "#a8a29a", line: "Look for signs; ask locally." },
};
export const ACCESS_ORDER: Access[] = ["public", "tours", "road", "check", "private", "gone"];

export type ExplorerFacts = {
  a: Access;
  /** Why we think so. */
  w: string;
  /** Wikidata's description ("ghost town in Nye County, Nevada"). */
  d?: string;
  /** Founded, and emptied (or demolished). */
  y0?: number;
  y1?: number;
  /** Population over the years: [year, people]. */
  pop?: [number, number][];
  /** A picture of it on Wikimedia Commons (its file name). */
  img?: string;
  /** Its English Wikipedia article. */
  wp?: string;
  drowned?: 1;
  mine?: 1;
};

let accessMemo: Promise<Record<string, Access>> | null = null;
/** Every explorer place's access, for the map's rings. */
export function accessIndex(): Promise<Record<string, Access>> {
  accessMemo ??= (async () => {
    const { cachedFetch } = await import("@/lib/atlas-model");
    return (await (await cachedFetch("/atlas/explorer/access.json")).json()) as Record<string, Access>;
  })();
  accessMemo.catch(() => (accessMemo = null));
  return accessMemo;
}

/** Abandoned buildings the map has looked up this session: what each was, and its access. */
const derelictFacts = new Map<string, ExplorerFacts>();
export function rememberDerelict(id: string, what: string, a: Access, why: string) {
  derelictFacts.set(id, { a, w: why, d: what });
}

const byState = new Map<string, Promise<Record<string, ExplorerFacts>>>();
/** What's known of one explorer place, or null. */
export async function explorerFacts(id: string): Promise<ExplorerFacts | null> {
  // Found live this session; otherwise it's in the state's file like the rest.
  const live = derelictFacts.get(id);
  if (live) return live;
  const st = id.split(":")[2];
  if (!st || !/^[A-Z]{2}$/.test(st)) return null;
  let got = byState.get(st);
  if (!got) {
    got = (async () => {
      const { cachedFetch } = await import("@/lib/atlas-model");
      const res = await cachedFetch(`/atlas/explorer/${st}.json`);
      return res.ok ? ((await res.json()) as Record<string, ExplorerFacts>) : {};
    })();
    byState.set(st, got);
    got.catch(() => byState.delete(st));
  }
  return (await got)[id] ?? null;
}

/** A Commons picture, sized for a card. */
export const commonsImage = (file: string, width = 640) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${width}`;

/** The story in a line or two: "Founded in 1876. Empty by 1919. A mining town." */
export function storyLines(f: ExplorerFacts, kind: string): string[] {
  const out: string[] = [];
  if (kind === "lost") {
    if (f.y0) out.push(`Built in ${f.y0}.`);
    out.push(f.y1 ? `Demolished in ${f.y1}.` : "Demolished.");
    return out;
  }
  if (f.y0 && f.y1) out.push(`Founded in ${f.y0}; empty by ${f.y1}.`);
  else if (f.y0) out.push(`Founded in ${f.y0}.`);
  else if (f.y1) out.push(`Empty by ${f.y1}.`);
  const peak = f.pop?.reduce((best, p) => (p[1] > best[1] ? p : best), [0, 0] as [number, number]);
  const last = f.pop?.at(-1);
  if (peak && peak[1] > 0 && last) out.push(`${peak[1].toLocaleString()} people in ${peak[0]}; ${last[1] ? `${last[1].toLocaleString()} in ${last[0]}` : `nobody by ${last[0]}`}.`);
  if (f.mine) out.push("A mining town.");
  if (f.drowned) out.push("Underwater now: a reservoir covers it.");
  return out;
}

/** Before you go: the hazards, and how to leave it. */
export const BEFORE_YOU_GO = [
  "Only go where you're allowed. Posted or fenced means no.",
  "Stay out of old buildings: floors and roofs give way without warning.",
  "Mine shafts can be hidden by brush and hundreds of feet deep. Stay well back.",
  "Watch for snakes, heat and sudden weather. Bring water, more than you think.",
  "There's often no signal: tell someone where you're going (check in below), and save the map before you lose it.",
  "Take only photos. Leave things as you found them.",
];
