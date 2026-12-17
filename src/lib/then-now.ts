// Then and now: old photos of an explorer place (before 1960), from the Library of Congress (its photo
// collections, and HABS/HAER survey photos) and Wikimedia Commons. Looked up on the server and kept
// a month (a week when nothing turned up).
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { STATE_NAMES } from "@/lib/state-names";

export type OldPhoto = {
  /** About 800 px wide. */
  src: string;
  /** A small copy, if the big one won't load. */
  thumb?: string;
  year: number | null;
  title: string;
  /** Who took it or holds it, and the license where there is one. */
  credit: string;
  /** The page it came from. */
  link: string;
  source: "loc" | "habs" | "commons";
};

const ID_RE = /^p:[a-z0-9]+:[A-Z]{2}:[\w:.!-]{1,120}$/;
/** Old enough to be "then". */
export const THEN_BEFORE = 1960;
const KEEP_DAYS = 30;
const EMPTY_DAYS = 7;
const MAX = 8;
const UA = "TheAmericanAtlas/1.0 (explorer then-and-now; https://theamericanatlas.app)";

const firstYear = (text: string) => {
  const m = /\b(1[789]\d\d)\b/.exec(text);
  return m ? Number(m[1]) : null;
};
const clean = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
/** The place's name shows up in the photo's title or description (searches can drift). */
const mentions = (text: string, name: string) => text.toLowerCase().includes(name.toLowerCase().replace(/\s*\(.*\)$/, ""));

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function fromLoc(name: string, state: string): Promise<OldPhoto[]> {
  const q = encodeURIComponent(`${name} ${state}`);
  const data = (await getJson(`https://www.loc.gov/photos/?q=${q}&dates=1840/${THEN_BEFORE - 1}&fo=json&c=25&at=results`)) as { results?: Record<string, unknown>[] };
  const out: OldPhoto[] = [];
  for (const r of data.results ?? []) {
    const title = clean(String(r.title ?? ""));
    const urls = (Array.isArray(r.image_url) ? r.image_url : []) as string[];
    const thumb = urls.at(-1)?.replace(/#.*$/, "");
    // The search hands back 150 px copies; the "r" copy is the reference size (about 640 px).
    const src = thumb?.replace(/_\d+px\.jpg$/, "r.jpg");
    const year = firstYear(String(r.date ?? ""));
    if (!src || !mentions(`${title} ${JSON.stringify(r.subject ?? "")} ${JSON.stringify(r.location ?? "")}`, name)) continue;
    if (year != null && year >= THEN_BEFORE) continue;
    out.push({ src, thumb, year, title, credit: "Library of Congress", link: String(r.url ?? r.id ?? "https://www.loc.gov"), source: "loc" });
  }
  return out;
}

async function fromHabs(name: string, state: string): Promise<OldPhoto[]> {
  const q = encodeURIComponent(`${name} ${state}`);
  const data = (await getJson(`https://www.loc.gov/pictures/search/?q=${q}&co=hh&fo=json`)) as { results?: Record<string, unknown>[] };
  const out: OldPhoto[] = [];
  for (const r of data.results ?? []) {
    const title = clean(String(r.title ?? ""));
    const when = String(r.created_published_date ?? "");
    const year = firstYear(when);
    const image = (r.image ?? {}) as { full?: string };
    // Survey photos from before 1960 only ("Documentation compiled after 1968" isn't then).
    if (!image.full || year == null || year >= THEN_BEFORE || /after/i.test(when) || !mentions(title, name)) continue;
    const links = (r.links ?? {}) as { item?: string };
    out.push({ src: image.full, year, title, credit: "Historic American Buildings Survey, Library of Congress", link: links.item ?? "https://www.loc.gov/pictures/collection/hh/", source: "habs" });
  }
  return out;
}

async function fromCommons(name: string, state: string): Promise<OldPhoto[]> {
  const search = encodeURIComponent(`"${name.replace(/\s*\(.*\)$/, "")}" ${state} filetype:bitmap`);
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=30&gsrsearch=${search}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=900&iiextmetadatafilter=DateTimeOriginal|LicenseShortName|Artist|ImageDescription&origin=*`;
  const data = (await getJson(url)) as { query?: { pages?: Record<string, { title: string; imageinfo?: Record<string, unknown>[] }> } };
  const out: OldPhoto[] = [];
  for (const p of Object.values(data.query?.pages ?? {})) {
    const ii = p.imageinfo?.[0] as { thumburl?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> } | undefined;
    const meta = ii?.extmetadata ?? {};
    const year = firstYear(clean(meta.DateTimeOriginal?.value ?? ""));
    if (!ii?.thumburl || year == null || year >= THEN_BEFORE) continue;
    const title = clean(meta.ImageDescription?.value ?? "") || p.title.replace(/^File:/, "").replace(/\.\w+$/, "");
    const artist = clean(meta.Artist?.value ?? "");
    const license = clean(meta.LicenseShortName?.value ?? "");
    out.push({ src: ii.thumburl, year, title: title.slice(0, 200), credit: [artist || "Wikimedia Commons", license].filter(Boolean).join(" · "), link: ii.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`, source: "commons" });
  }
  return out;
}

/** Oldest first, one of each picture. */
function tidy(list: OldPhoto[]): OldPhoto[] {
  const seen = new Set<string>();
  return list
    .filter((p) => !seen.has(p.src) && seen.add(p.src))
    .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999))
    .slice(0, MAX);
}

export const oldPhotos = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { placeId?: unknown } | null)?.placeId ?? "");
    if (!ID_RE.test(id)) throw new Error("Which place?");
    return { placeId: id };
  })
  .handler(async ({ data }): Promise<{ photos: OldPhoto[] }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const [kept] = await sql<{ photos: OldPhoto[] | string; fresh: boolean }>`
      select photos, fetched_at > now() - (case when jsonb_array_length(photos) = 0 then ${EMPTY_DAYS}::int else ${KEEP_DAYS}::int end) * interval '1 day' as fresh
      from explorer_old_photos where place_id = ${data.placeId}`;
    const keptPhotos = kept ? (typeof kept.photos === "string" ? (JSON.parse(kept.photos) as OldPhoto[]) : kept.photos) : null;
    if (kept?.fresh && keptPhotos) return { photos: keptPhotos };
    const { canonicalPlace } = await import("@/lib/catalog.server");
    const place = await canonicalPlace(data.placeId);
    if (!place) throw new Error("That place isn't in the atlas.");
    const state = STATE_NAMES[data.placeId.split(":")[2] ?? ""] ?? "";
    const got = await Promise.allSettled([fromLoc(place.name, state), fromHabs(place.name, state), fromCommons(place.name, state)]);
    // Every source down: don't keep "nothing", try again next time.
    if (got.every((g) => g.status === "rejected")) return { photos: keptPhotos ?? [] };
    const photos = tidy(got.flatMap((g) => (g.status === "fulfilled" ? g.value : [])));
    await sql`
      insert into explorer_old_photos (place_id, photos, fetched_at) values (${data.placeId}, ${JSON.stringify(photos)}::jsonb, now())
      on conflict (place_id) do update set photos = excluded.photos, fetched_at = now()`;
    return { photos };
  });

/** Tests: set a place's old photos without looking them up. */
export const devOldPhotos = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => input as { placeId: string; photos: OldPhoto[] })
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`
      insert into explorer_old_photos (place_id, photos, fetched_at) values (${data.placeId}, ${JSON.stringify(data.photos)}::jsonb, now())
      on conflict (place_id) do update set photos = excluded.photos, fetched_at = now()`;
    return true;
  });
