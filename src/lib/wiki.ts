/**
 * A place's Wikipedia article: found from the phone (Wikipedia allows that directly, so nothing goes
 * through our server), by looking for articles near the place whose title matches its name, or else
 * by searching for the name and checking the article is near. Kept on the phone a month, misses too.
 */
import { kvStore } from "@/lib/idb-kv";

export type WikiPage = { title: string; extract: string; image: string | null; url: string };

const API = "https://en.wikipedia.org/w/api.php";
const SUMMARY = "https://en.wikipedia.org/api/rest_v1/page/summary/";
const store = kvStore("wiki");
const KEEP_MS = 30 * 86_400_000;
type Kept = { at: number; page: WikiPage | null };

/** Words of a name, for matching: lowercase, no punctuation, no little words or parenthesized bits. */
function words(name: string) {
  const SKIP = new Set(["the", "of", "and", "at", "a", "in", "on", "state", "national", "park", "county", "historic", "site", "museum", "inc", "co"]);
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !SKIP.has(w));
}

/** How well a title matches a name: the share of the name's words in the title (all words count, little ones too, when nothing else is left). */
function score(name: string, title: string) {
  let a = words(name);
  let b = new Set(words(title));
  if (!a.length) {
    a = name.toLowerCase().split(/\W+/).filter(Boolean);
    b = new Set(title.toLowerCase().split(/\W+/).filter(Boolean));
  }
  if (!a.length) return 0;
  return a.filter((w) => b.has(w)).length / a.length;
}

async function getJson(url: string) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Wikipedia: ${res.status}`);
  return res.json() as Promise<Record<string, unknown>>;
}

function feetApart(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dy = (lat1 - lat2) * 364_000;
  const dx = (lon1 - lon2) * 364_000 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/** The article's title: one nearby whose title matches the name, or a search hit that's near. */
async function findTitle(name: string, lat: number, lon: number, state: string | null): Promise<string | null> {
  const near = await getJson(`${API}?action=query&list=geosearch&gscoord=${lat}|${lon}&gsradius=3000&gslimit=40&format=json&origin=*`);
  const hits = ((near.query as { geosearch?: { title: string; dist: number }[] } | undefined)?.geosearch ?? [])
    .map((h) => ({ title: h.title, s: score(name, h.title), dist: h.dist }))
    .filter((h) => h.s >= 0.6)
    .sort((a, b) => b.s - a.s || a.dist - b.dist);
  if (hits[0]) return hits[0].title;
  // A big place's article can sit far from its pin (a park, a lake): search, then check it's within 25 miles.
  const q = encodeURIComponent(`${name}${state ? ` ${state}` : ""}`);
  const found = await getJson(`${API}?action=query&generator=search&gsrsearch=${q}&gsrlimit=5&prop=coordinates&format=json&origin=*`);
  const pages = Object.values((found.query as { pages?: Record<string, { title: string; index: number; coordinates?: { lat: number; lon: number }[] }> } | undefined)?.pages ?? {})
    .sort((a, b) => a.index - b.index)
    .filter((p) => score(name, p.title) >= 0.6)
    .filter((p) => !p.coordinates?.[0] || feetApart(lat, lon, p.coordinates[0].lat, p.coordinates[0].lon) < 25 * 5280);
  return pages[0]?.title ?? null;
}

/** An article's summary by its title (null: none, or a disambiguation page). */
export async function wikiSummary(title: string): Promise<WikiPage | null> {
  const sum = await getJson(`${SUMMARY}${encodeURIComponent(title.replace(/ /g, "_"))}`);
  if (sum.type === "disambiguation" || typeof sum.extract !== "string" || !sum.extract.trim()) return null;
  const thumb = (sum.thumbnail as { source?: string } | undefined)?.source ?? null;
  const link = ((sum.content_urls as { mobile?: { page?: string } } | undefined)?.mobile?.page as string | undefined) ?? `https://en.m.wikipedia.org/wiki/${encodeURIComponent(title)}`;
  return { title: String(sum.title ?? title), extract: sum.extract.trim(), image: thumb, url: link };
}

/** More of an article than its summary: the first few thousand characters as plain text, sections in paragraphs (null: couldn't). */
export async function wikiLonger(title: string): Promise<string | null> {
  const r = await getJson(`${API}?action=query&prop=extracts&explaintext=1&exsectionformat=plain&exchars=4000&redirects=1&titles=${encodeURIComponent(title)}&format=json&origin=*`);
  const page = Object.values((r.query as { pages?: Record<string, { extract?: string }> } | undefined)?.pages ?? {})[0];
  const text = page?.extract?.replace(/\n{3,}/g, "\n\n").trim();
  return text && text.length > 40 ? text : null;
}

/** A place's Wikipedia summary (null: none found). */
export async function wikiFor(place: { id: string; name: string; lat: number | null; lon: number | null; state?: string | null }): Promise<WikiPage | null> {
  const kept = await store.get<Kept>(place.id).catch(() => undefined);
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.page;
  if (place.lat == null || place.lon == null) return null;
  let page: WikiPage | null = null;
  const title = await findTitle(place.name, place.lat, place.lon, place.state ?? null);
  if (title) page = await wikiSummary(title);
  void store.put(place.id, { at: Date.now(), page } satisfies Kept).catch(() => undefined);
  return page;
}

/** Kinds of places worth a Wikipedia card when you get there (not roads, counties, towns, chains or stores). */
const NO_CARD = new Set(["route", "county", "town", "state", "chain", "market", "stateline", "crossing", "drive"]);
export function wikiWorthy(category: string) {
  return !NO_CARD.has(category);
}
