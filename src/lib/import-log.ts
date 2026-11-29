/**
 * Import a travel log CSV (the Export in the Stops view): its places come back as saved places with
 * their visits, dates and notes, and its GPS stops as stops.
 *
 * The CSV has each place's name, kind, state and coordinates but not its atlas id, so each one is
 * found again in the atlas (the same data the Add tab uses): a county, a numbered road, a state, or a
 * place of that kind with that name in that state, the nearest if there's more than one. Points,
 * names and road shapes come from the atlas, as when you add a place by hand.
 */
import { loadCounties, loadRoads, findStatePlace } from "@/lib/atlas-model";
import type { Mark } from "@/lib/marks";
import { countyToMark } from "@/lib/counties";
import { placeToMark, roadToMark, stateToMark } from "@/lib/nearby";
import { categoryName } from "@/lib/place-kinds";
import type { GpsStop } from "@/lib/stops";

export type LoggedVisit = { visitedOn: string | null; note: string; order: number };
export type LoggedPlace = { name: string; kind: string; state: string; lat: number | null; lon: number | null; visits: LoggedVisit[] };
export type TravelLog = { places: LoggedPlace[]; stops: GpsStop[]; badRows: number };

/** RFC 4180-style CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const num = (text: string) => {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) ? n : null;
};

/** "3:45 PM", "3:45 p.m.", "15:45" → minutes after midnight. */
function minutesOf(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s*m?\.?$/i.exec(text.trim().replace(/\u202f|\u00a0/g, " "));
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.toLowerCase();
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** A stable stop id from its time and place, so importing the same file twice doesn't double up. */
function stopId(day: string, minutes: number, lat: number, lon: number) {
  let h = 2166136261;
  for (const ch of `${day}|${minutes}|${lat.toFixed(5)}|${lon.toFixed(5)}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return `s-imp-${h.toString(36)}`;
}

/** Read an exported travel log. Throws if it isn't one. */
export function readTravelLog(text: string): TravelLog {
  const rows = parseCsv(text);
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const need = ["date", "type", "name", "kind", "state", "visit", "latitude", "longitude", "note", "time", "minutes"];
  if (need.some((n) => col(n) < 0)) throw new Error("That isn't a travel log from the Export button.");
  const at = Object.fromEntries(need.map((n) => [n, col(n)])) as Record<(typeof need)[number], number>;
  const places = new Map<string, LoggedPlace>();
  const stops: GpsStop[] = [];
  let badRows = 0;
  for (const r of rows.slice(1)) {
    const get = (k: keyof typeof at) => (r[at[k]] ?? "").trim();
    const type = get("type").toLowerCase();
    const day = get("date");
    const state = get("state").toUpperCase();
    const lat = num(get("latitude"));
    const lon = num(get("longitude"));
    if (type === "place") {
      const name = get("name");
      if (!name) {
        badRows++;
        continue;
      }
      const kind = get("kind");
      const key = `${state}|${kind.toLowerCase()}|${name.toLowerCase()}`;
      let place = places.get(key);
      if (!place) {
        place = { name, kind, state, lat, lon, visits: [] };
        places.set(key, place);
      }
      place.visits.push({ visitedOn: DAY_RE.test(day) ? day : null, note: get("note").slice(0, 500), order: num(get("visit")) ?? place.visits.length + 1 });
    } else if (type === "stop") {
      const minutes = minutesOf(get("time"));
      const stay = num(get("minutes"));
      if (!DAY_RE.test(day) || minutes == null || lat == null || lon == null || stay == null) {
        badRows++;
        continue;
      }
      const [y, mo, d] = day.split("-").map(Number) as [number, number, number];
      const start = new Date(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60).getTime();
      stops.push({
        id: stopId(day, minutes, lat, lon),
        lat,
        lon,
        start,
        end: start + Math.max(1, stay) * 60_000,
        label: get("name").slice(0, 120),
        state: /^[A-Z]{2}$/.test(state) ? state : "",
        poiId: null,
      });
    } else badRows++;
  }
  for (const place of places.values()) place.visits.sort((a, b) => a.order - b.order);
  return { places: [...places.values()], stops, badRows };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type StateBox = { abbr: string; name: string; w: number; s: number; e: number; n: number };

/** The atlas place a logged one is, or null. */
export async function findLoggedPlace(place: LoggedPlace, states: StateBox[]): Promise<Mark | null> {
  const { name, kind, state, lat, lon } = place;
  if (kind === categoryName("state")) {
    const box = states.find((s) => s.abbr === state || norm(s.name) === norm(name));
    return box ? stateToMark(box) : null;
  }
  if (!/^[A-Z]{2}$/.test(state)) return null;
  if (kind === categoryName("county")) {
    const rows = await loadCounties(state);
    const want = norm(name).replace(/ (county|parish|borough|census area|city and borough|municipality)$/, "");
    const hit = rows.find((c) => norm(c.name) === norm(name)) ?? rows.find((c) => norm(c.name).replace(/ (county|parish|borough|census area|city and borough|municipality)$/, "") === want);
    return hit ? countyToMark(hit, state) : null;
  }
  if (kind === categoryName("route")) {
    const rows = await loadRoads(state);
    const hit = rows.find((r) => norm(r.name) === norm(name));
    return hit ? roadToMark(hit, state) : null;
  }
  const hit = await findStatePlace(state, name, (category, placeName) => categoryName(category, placeName) === kind, lat, lon);
  return hit ? placeToMark(hit.place, hit.category, state) : null;
}
