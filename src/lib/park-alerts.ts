/**
 * Park alerts from the National Park Service (developer.nps.gov): closures, dangers, cautions and
 * news for national parks, monuments, seashores and the rest, for the parks near you or the one
 * you tapped. Needs the server secret NPS_API_KEY (free, from nps.gov); without it, there are none.
 *
 * The park list (codes, names, where they are) is kept a day; all the alerts, 30 minutes.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type ParkAlert = { title: string; text: string; kind: "closure" | "danger" | "caution" | "info"; url: string | null; at: number | null };
export type ParkAlerts = { code: string; park: string; url: string; miles: number | null; alerts: ParkAlert[] };

type NpsPark = { code: string; name: string; lat: number; lon: number; url: string; words: string; about: string; image: string | null };
const API = process.env.NPS_API_URL || "https://developer.nps.gov/api/v1";
const DAY = 86_400_000;
let parks: { at: number; list: Promise<NpsPark[]> } | null = null;
let alerts: { at: number; byPark: Promise<Map<string, ParkAlert[]>> } | null = null;

async function nps(path: string, key: string): Promise<{ data?: Record<string, unknown>[] }> {
  const res = await fetch(`${API}${path}${path.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(20_000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`NPS ${res.status}`);
  return res.json() as Promise<{ data?: Record<string, unknown>[] }>;
}

/** A park's name boiled down for matching: "Zion National Park" and "Zion NP" both give "zion". */
export function parkWords(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[ʻ'’.]/g, "")
    .replace(/&/g, " and ")
    .replace(/\b(national|park|parks|and|preserve|monument|memorial|historical|historic|site|seashore|lakeshore|recreation|area|nra|np|nm|nhp|nhs|scenic|riverway|river|parkway|trail|battlefield|military|of|the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function loadParks(key: string): Promise<NpsPark[]> {
  if (!parks || Date.now() - parks.at > DAY) {
    const list = nps("/parks?limit=600&fields=latitude,longitude,images", key).then((r) =>
      (r.data ?? [])
        .map((p): NpsPark => ({
          code: String(p.parkCode ?? ""),
          name: String(p.fullName ?? ""),
          lat: Number(p.latitude),
          lon: Number(p.longitude),
          url: String(p.url ?? ""),
          words: parkWords(String(p.fullName ?? "")),
          about: String(p.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 900),
          image: ((p.images as { url?: unknown }[] | undefined) ?? []).map((i) => i.url).find((u): u is string => typeof u === "string" && /^https:\/\//.test(u)) ?? null,
        }))
        .filter((p) => p.code && Number.isFinite(p.lat) && Number.isFinite(p.lon)),
    );
    parks = { at: Date.now(), list };
    list.catch(() => (parks = null));
  }
  return parks.list;
}

const KINDS: Record<string, ParkAlert["kind"]> = { "park closure": "closure", danger: "danger", caution: "caution", information: "info" };

function loadAlerts(key: string): Promise<Map<string, ParkAlert[]>> {
  if (!alerts || Date.now() - alerts.at > 30 * 60_000) {
    const byPark = nps("/alerts?limit=1500", key).then((r) => {
      const out = new Map<string, ParkAlert[]>();
      for (const a of r.data ?? []) {
        const code = String(a.parkCode ?? "");
        if (!code) continue;
        const when = Date.parse(String(a.lastIndexedDate ?? ""));
        const alert: ParkAlert = {
          title: String(a.title ?? "").trim().slice(0, 160),
          text: String(a.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 600),
          kind: KINDS[String(a.category ?? "").toLowerCase()] ?? "info",
          url: typeof a.url === "string" && /^https?:\/\//.test(a.url) ? a.url : null,
          at: Number.isFinite(when) ? when : null,
        };
        if (alert.title) out.set(code, [...(out.get(code) ?? []), alert]);
      }
      // Closures and dangers first.
      const rank = { closure: 0, danger: 1, caution: 2, info: 3 };
      for (const list of out.values()) list.sort((x, y) => rank[x.kind] - rank[y.kind]);
      return out;
    });
    alerts = { at: Date.now(), byPark };
    byPark.catch(() => (alerts = null));
  }
  return alerts.byPark;
}

const milesBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
};

export const parkAlerts = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    const at = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
    const name = typeof row.name === "string" ? row.name.slice(0, 120) : "";
    if (!at && !name) throw new Error("Where?");
    return { at, name, miles: Math.min(80, Math.max(1, Number(row.miles) || 40)) };
  })
  .handler(async ({ data }): Promise<{ on: boolean; parks: ParkAlerts[] }> => {
    const { env } = await import("@/lib/env.server");
    const key = env("NPS_API_KEY");
    if (!key) return { on: false, parks: [] };
    const [list, byPark] = await Promise.all([loadParks(key), loadAlerts(key)]);
    let picked: { p: NpsPark; miles: number | null }[];
    if (data.name) {
      // A park by name (the one tapped): its words, and near where it is if we know.
      const want = parkWords(data.name);
      const same = list.filter((p) => p.words === want || (want.length > 3 && (p.words.startsWith(want) || want.startsWith(p.words))));
      const best = same.sort((x, y) => (data.at ? milesBetween(data.at, x) - milesBetween(data.at, y) : 0))[0];
      picked = best ? [{ p: best, miles: data.at ? milesBetween(data.at, best) : null }] : [];
    } else {
      picked = list
        .map((p) => ({ p, miles: milesBetween(data.at!, p) }))
        .filter((x) => x.miles <= data.miles)
        .sort((x, y) => x.miles - y.miles)
        .slice(0, 4);
    }
    return {
      on: true,
      parks: picked
        .map(({ p, miles }) => ({ code: p.code, park: p.name, url: p.url, miles: miles === null ? null : Math.round(miles), alerts: byPark.get(p.code) ?? [] }))
        .filter((x) => data.name || x.alerts.length),
    };
  });

/** A park unit's own description from the Park Service (write-up.ts), matched by name and near where it is. */
export const npsAbout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name.slice(0, 160) : "";
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Which park?");
    return { name, at: { lat, lon } };
  })
  .handler(async ({ data }): Promise<{ title: string; text: string; url: string; image: string | null } | null> => {
    const { env } = await import("@/lib/env.server");
    const key = env("NPS_API_KEY");
    if (!key) return null;
    const want = parkWords(data.name);
    if (!want) return null;
    const list = await loadParks(key).catch(() => [] as NpsPark[]);
    const best = list
      .filter((p) => p.about && (p.words === want || (want.length > 3 && (p.words.startsWith(want) || want.startsWith(p.words)))))
      .map((p) => ({ p, miles: milesBetween(data.at, p) }))
      .filter((x) => x.miles < 60)
      .sort((x, y) => x.miles - y.miles)[0];
    return best ? { title: best.p.name, text: best.p.about, url: best.p.url, image: best.p.image } : null;
  });
