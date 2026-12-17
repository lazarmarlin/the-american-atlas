/**
 * The explorer part of a place's card (ghost towns, ruins, lost landmarks, old rail lines): whether
 * you can go (and why we think so), its story (founded, emptied, its people over the years), the
 * golden hour there today, a compass to where a lost landmark stood, and before you go: the hazards.
 * Condition reports, the safety check-in and then-and-now come in below (explorer-*.tsx).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Navigation2, Sunset } from "lucide-react";
import { ACCESS, BEFORE_YOU_GO, commonsImage, explorerFacts, storyLines, type ExplorerFacts } from "@/lib/explorer";
import { clockOf, sunDay } from "@/lib/sun-day";
import { useHeading } from "@/lib/heading";
import { ExplorerReports } from "@/components/explorer-reports";
import { CheckinPanel } from "@/components/explorer-checkin";
import { ThenNow } from "@/components/then-now";
import { lastKnownFix, milesBetween } from "@/lib/nearby";
import { bearing } from "@/lib/motion";

type Place = { id: string; name: string; category: string; state: string; lat: number | null; lon: number | null };

const POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];

/** "3.2 mi northeast of you" from the phone's last known spot (null when there isn't one). */
export function distanceFromYou(lat: number | null, lon: number | null): string | null {
  if (lat == null || lon == null) return null;
  const fix = lastKnownFix();
  if (!fix) return null;
  const miles = milesBetween(fix.lat, fix.lon, lat, lon);
  if (miles < 0.05) return "You're here";
  const far = miles < 0.2 ? `${Math.round((miles * 5280) / 10) * 10} ft` : miles < 10 ? `${miles.toFixed(1)} mi` : `${Math.round(miles).toLocaleString()} mi`;
  return `${far} ${POINTS[Math.round(bearing(fix, { lat, lon }) / 45) % 8]} of you`;
}

/** The short card's line for an explorer place: can you go, and how far it is. */
export function ExplorerPeek({ mark }: { mark: Place }) {
  const [facts, setFacts] = useState<ExplorerFacts | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void explorerFacts(mark.id).then((f) => live && setFacts(f), () => live && setFacts(null));
    return () => {
      live = false;
    };
  }, [mark.id]);
  const access = facts ? ACCESS[facts.a] : null;
  const away = distanceFromYou(mark.lat, mark.lon);
  if (!access && !away) return null;
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="explorer-peek">
      {access ? (
        <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: access.color }}>
          {access.label}
        </span>
      ) : null}
      {away ? <span className="text-muted">{away}</span> : null}
    </p>
  );
}

export function ExplorerSection({ mark, children }: { mark: Place; children?: ReactNode }) {
  const [facts, setFacts] = useState<ExplorerFacts | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setFacts(undefined);
    void explorerFacts(mark.id)
      .then((f) => live && setFacts(f))
      .catch(() => live && setFacts(null));
    return () => {
      live = false;
    };
  }, [mark.id]);
  const lines = facts ? storyLines(facts, mark.category) : [];
  const access = facts ? ACCESS[facts.a] : null;
  return (
    <section className="mt-4 rounded-card border border-line bg-bg p-3" aria-label="Exploring" data-testid="explorer-section">
      <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Exploring</p>
      {facts === undefined ? <p className="mt-1 text-sm text-faint">Looking it up…</p> : null}
      {access && facts ? (
        <div className="mt-1.5 flex items-start gap-2">
          <span className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-white" style={{ background: access.color }} data-testid="access-badge">
            {access.label}
          </span>
          <p className="min-w-0 text-sm leading-snug">{facts.w}</p>
        </div>
      ) : facts === null ? (
        <p className="mt-1 text-sm">Who owns it isn't known: look for signs, and ask locally.</p>
      ) : null}
      {distanceFromYou(mark.lat, mark.lon) ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted" data-testid="explorer-distance">
          <Navigation2 className="size-3.5" aria-hidden /> {distanceFromYou(mark.lat, mark.lon)}
        </p>
      ) : null}
      {facts?.img || lines.length || facts?.d ? (
        <div className="mt-3 flex gap-3">
          {facts?.img ? <img src={commonsImage(facts.img, 320)} alt="" loading="lazy" className="size-20 shrink-0 rounded-lg object-cover" /> : null}
          <div className="min-w-0">
            {lines.map((l) => (
              <p key={l} className="text-sm leading-snug">
                {l}
              </p>
            ))}
            {facts?.d && !lines.length ? <p className="text-sm text-muted first-letter:uppercase">{facts.d}.</p> : null}
          </div>
        </div>
      ) : null}
      {facts?.pop && facts.pop.length >= 2 ? <PeopleChart pop={facts.pop} /> : null}
      <ThenNow placeId={mark.id} name={mark.name} />
      <ExplorerReports placeId={mark.id} />
      {mark.lat != null && mark.lon != null ? <GoldenHour lat={mark.lat} lon={mark.lon} /> : null}
      {mark.category === "lost" && mark.lat != null && mark.lon != null ? <WhereItStood lat={mark.lat} lon={mark.lon} /> : null}
      {mark.category !== "lost" ? <CheckinPanel place={mark} /> : null}
      {children}
      {mark.category !== "lost" ? (
        <details className="mt-3 group">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-sm font-semibold">
            Before you go
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mt-1.5 grid list-disc gap-1 pl-5 text-sm leading-snug text-muted">
            {BEFORE_YOU_GO.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

/** How many people lived there over the years: a bar a count. */
function PeopleChart({ pop }: { pop: [number, number][] }) {
  const max = Math.max(1, ...pop.map(([, n]) => n));
  return (
    <figure className="mt-3" aria-label={`Population: ${pop.map(([y, n]) => `${n} in ${y}`).join(", ")}`}>
      <div className="flex h-16 items-end gap-1" data-testid="people-chart">
        {pop.map(([y, n]) => (
          <div key={y} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-0.5">
            <span className="text-[9px] tabular-nums text-faint">{n >= 1000 ? `${Math.round(n / 100) / 10}k` : n}</span>
            <span className="w-full rounded-t-sm bg-[#b39b7d]" style={{ height: `${Math.max(2, (n / max) * 44)}px` }} />
          </div>
        ))}
      </div>
      <div className="mt-0.5 flex gap-1">
        {pop.map(([y]) => (
          <span key={y} className="min-w-0 flex-1 text-center text-[9px] tabular-nums text-faint">
            {y}
          </span>
        ))}
      </div>
      <figcaption className="mt-0.5 text-[11px] text-faint">People living there, by the count</figcaption>
    </figure>
  );
}

/** The best light for photos there today (and sunset). */
function GoldenHour({ lat, lon }: { lat: number; lon: number }) {
  const day = useMemo(() => sunDay(new Date(), lat, lon), [lat, lon]);
  if (!day.eveningGoldenStart || !day.sunset) return null;
  const now = Date.now();
  const past = now > day.sunset.getTime();
  const tomorrow = past ? sunDay(new Date(now + 86_400_000), lat, lon) : null;
  return (
    <p className="mt-3 flex items-start gap-2 text-sm" data-testid="golden-hour">
      <Sunset className="mt-0.5 size-4 shrink-0 text-[#e0a640]" aria-hidden="true" />
      <span>
        {past && tomorrow?.sunrise && tomorrow.morningGoldenEnd
          ? `Golden hour tomorrow morning: ${clockOf(tomorrow.sunrise)}–${clockOf(tomorrow.morningGoldenEnd)}.`
          : `Golden hour today: ${clockOf(day.eveningGoldenStart)}–${clockOf(day.sunset)} (sunset).`}
        {day.sunrise && day.morningGoldenEnd && !past ? <span className="block text-xs text-muted">Or first thing: {clockOf(day.sunrise)}–{clockOf(day.morningGoldenEnd)}.</span> : null}
        <span className="block text-[11px] text-faint">Your phone's time.</span>
      </span>
    </p>
  );
}

const toRad = (d: number) => (d * Math.PI) / 180;
function bearingTo(from: { lat: number; lon: number }, to: { lat: number; lon: number }) {
  const y = Math.sin(toRad(to.lon - from.lon)) * Math.cos(toRad(to.lat));
  const x = Math.cos(toRad(from.lat)) * Math.sin(toRad(to.lat)) - Math.sin(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.cos(toRad(to.lon - from.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
function feetApart(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lon - a.lon) / 2) ** 2;
  return 20_902_231 * 2 * Math.asin(Math.sqrt(h));
}

/** A lost landmark: an arrow to where it stood, and how far. */
export function WhereItStood({ lat, lon }: { lat: number; lon: number }) {
  const [on, setOn] = useState(false);
  const [here, setHere] = useState<{ lat: number; lon: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const heading = useHeading(on);
  const watch = useRef<number | null>(null);
  useEffect(() => {
    if (!on) return;
    if (!("geolocation" in navigator)) {
      setNote("This phone can't tell where it is.");
      return;
    }
    const got = (p: GeolocationPosition) => {
      setHere({ lat: p.coords.latitude, lon: p.coords.longitude });
      setNote(null);
    };
    watch.current = navigator.geolocation.watchPosition(
      got,
      // Watching can drop out (a phone waking, a permission prompt): one plain read before saying so.
      () => navigator.geolocation.getCurrentPosition(got, () => setNote((n) => n ?? "Couldn't read your location. Is location on?"), { enableHighAccuracy: true, timeout: 10_000 }),
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    return () => {
      if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    };
  }, [on]);
  if (!on)
    return (
      <button type="button" onClick={() => void import("@/lib/heading").then(({ askForCompass }) => askForCompass()).finally(() => setOn(true))} className="mt-3 flex h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
        <Navigation2 className="size-4" /> Find where it stood
      </button>
    );
  const feet = here ? feetApart(here, { lat, lon }) : null;
  const toward = here ? bearingTo(here, { lat, lon }) : null;
  const turn = toward != null ? toward - (heading ?? 0) : 0;
  const refresh = () =>
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        setHere({ lat: p.coords.latitude, lon: p.coords.longitude });
        setNote(null);
      },
      () => setNote("Couldn't read your location. Is location on?"),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  return (
    <div className="mt-3 flex items-center gap-3" data-testid="where-it-stood">
      <button type="button" onClick={refresh} aria-label="Update where I am" className="grid size-14 shrink-0 place-items-center rounded-full border border-line bg-surface">
        <Navigation2 className="size-7 text-[#9b8fb0] transition-transform" style={{ transform: `rotate(${turn}deg)` }} aria-hidden="true" />
      </button>
      <p className="text-sm leading-snug">
        {note ?? (feet == null ? "Finding you…" : feet < 80 ? "You're standing where it stood." : feet < 1000 ? `${Math.round(feet)} ft that way.` : `${(feet / 5280).toFixed(feet < 52800 ? 1 : 0)} mi that way.`)}
        {heading == null && feet != null && feet >= 80 ? <span className="block text-xs text-muted">No compass on this phone: the arrow's from north (up).</span> : null}
      </p>
    </div>
  );
}
