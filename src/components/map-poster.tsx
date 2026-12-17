/**
 * Map posters (map-poster.ts): the year poster from Recap, the trip poster from a trip's recap.
 * Shows the poster, then save it (a print-size PNG) or send it to a chat.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Send } from "lucide-react";
import { ScreenHeader } from "@/components/screen-header";
import { SendImageSheet } from "@/components/chat-send";
import { useBackClose } from "@/lib/sheet-back";
import type { Mark } from "@/lib/marks";
import type { Trip, TripCard } from "@/lib/trips";
import { tripDates } from "@/lib/trips";

function PosterScreen({ eyebrow, title, filename, make, onClose }: { eyebrow: string; title: string; filename: string; make: () => Promise<Blob>; onClose: () => void }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  useBackClose(onClose);
  useEffect(() => {
    let dead = false;
    let made: string | null = null;
    setBlob(null);
    setError(null);
    make()
      .then((b) => {
        if (dead) return;
        made = URL.createObjectURL(b);
        setBlob(b);
        setUrl(made);
      })
      .catch((err) => {
        if (!dead) setError(err instanceof Error ? err.message : "Couldn't draw the poster.");
      });
    return () => {
      dead = true;
      if (made) URL.revokeObjectURL(made);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filename]);

  const save = async () => {
    if (!blob) return;
    try {
      const { shareBlob } = await import("@/lib/share-file");
      const how = await shareBlob(filename, blob, title);
      setNote(how === "saved" ? "Saved. It's print size: 16 × 24 in, or 8 × 12 in sharper." : "Handed to your phone to save or print.");
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setNote("Couldn't save the poster.");
    }
  };

  return createPortal(
    <div role="dialog" aria-label={title} className="screen-top fixed inset-0 z-50 flex flex-col bg-bg">
      <ScreenHeader eyebrow={eyebrow} title={title} onBack={onClose} />
      <div className="safe-bottom min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {error ? <p className="text-sm text-accent">{error}</p> : null}
        {url ? (
          <img src={url} alt={title} data-testid="poster-image" className="mx-auto w-full max-w-md rounded-sm border border-line shadow-lg" />
        ) : !error ? (
          <div className="mx-auto grid aspect-[2/3] w-full max-w-md place-items-center rounded-sm border border-line text-sm text-muted">Drawing the map…</div>
        ) : null}
        {blob ? (
          <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2">
            <button type="button" onClick={() => void save()} className="flex h-12 items-center justify-center gap-2 rounded-lg border border-ink bg-elevated text-sm">
              <Download className="size-4" aria-hidden /> Save poster
            </button>
            <button type="button" onClick={() => setSending(true)} className="flex h-12 items-center justify-center gap-2 rounded-lg border border-line text-sm">
              <Send className="size-4" aria-hidden /> Send to a chat
            </button>
          </div>
        ) : null}
        {note ? <p className="mx-auto mt-2 max-w-md text-xs text-muted">{note}</p> : null}
      </div>
      {sending && blob ? <SendImageSheet label={`Send the poster`} makeImage={async () => blob} onClose={() => setSending(false)} /> : null}
    </div>,
    document.body,
  );
}

const visitDays = (m: Mark) => [m.visitedOn, ...m.visits.map((v) => v.visitedOn)].filter((d): d is string => !!d);

/** The years you have places in, newest first (this year always there). */
export function posterYears(marks: Mark[]) {
  const years = new Set<number>([new Date().getFullYear()]);
  for (const m of marks) for (const d of visitDays(m)) years.add(Number(d.slice(0, 4)));
  return [...years].filter((y) => y > 1900).sort((a, b) => b - a);
}

export function YearPoster({ year, name, marks, onClose }: { year: number; name: string; marks: Mark[]; onClose: () => void }) {
  return (
    <PosterScreen
      eyebrow="Year map poster"
      title={`Your ${year}`}
      filename={`atlas-${year}-poster.png`}
      onClose={onClose}
      make={async () => {
        const [{ drawYearPoster }, { listTrips, tripTrack }, { getRecap }, { trackLines, thinLines }] = await Promise.all([
          import("@/lib/map-poster"),
          import("@/lib/trips"),
          import("@/lib/recap"),
          import("@/lib/trip-track"),
        ]);
        const tz = new Date().getTimezoneOffset();
        const [trips, recap] = await Promise.all([
          listTrips().catch(() => [] as Trip[]),
          getRecap({ data: { from: `${year}-01-01`, to: `${year}-12-31`, tz } }).catch(() => null),
        ]);
        // The routes of the year's trips.
        const start = new Date(year, 0, 1).getTime();
        const end = new Date(year + 1, 0, 1).getTime();
        const these = trips.filter((t) => t.startedAt && t.startedAt < end && (t.endedAt ?? Date.now()) >= start).slice(0, 40);
        const tracks = await Promise.all(these.map((t) => tripTrack({ data: t.id }).catch(() => [])));
        const lines = tracks.flatMap((track) => thinLines(trackLines(track.filter((p) => p[2] >= start && p[2] < end)), 300));
        return drawYearPoster({ year, name, marks, lines, miles: recap ? recap.miles : null });
      }}
    />
  );
}

export function TripPoster({ trip, card, marks, name, onClose }: { trip: Trip; card: TripCard; marks: Mark[]; name: string; onClose: () => void }) {
  return (
    <PosterScreen
      eyebrow="Trip map poster"
      title={trip.name}
      filename={`atlas-trip-${trip.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "poster"}.png`}
      onClose={onClose}
      make={async () => {
        const { drawTripPoster } = await import("@/lib/map-poster");
        const ids = new Set(trip.stops.map((s) => s.poiId));
        const counties = marks.filter((m) => m.category === "county" && ids.has(m.id)).map((m) => m.id);
        return drawTripPoster({
          name: trip.name,
          dates: card.from ? tripDates(card) : "",
          who: name,
          lines: card.lines,
          dots: card.dots,
          marks,
          counties,
          stats: { miles: card.miles, stops: card.places, fresh: card.fresh, counties: card.counties, states: card.states.length },
        });
      }}
    />
  );
}
