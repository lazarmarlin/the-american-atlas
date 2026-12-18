// The Road Trip on the Play tab: eight stops across the country, each a rival with a twist.
import { useEffect, useState } from "react";
import { Check, Lock, MapPin } from "lucide-react";
import { STOPS, stopDeck, type Stop } from "@/lib/sightings/campaign";
import { REGIONS } from "@/lib/sightings/cards";
import { AI_LEVELS } from "@/lib/sightings/ai";
import { newSolo, saveSolo, type SoloSave } from "@/lib/sightings/solo";

export function RoadTrip({ deck, fastDraw, caught = [], onPlay }: { deck: { name: string; cards: string[] } | null; fastDraw: boolean; caught?: string[]; onPlay: (save: SoloSave) => void }) {
  const [cleared, setCleared] = useState<string[] | null>(null);
  useEffect(() => {
    void import("@/lib/sightings/campaign")
      .then((m) => m.campaignProgress())
      .then((r) => setCleared(r.cleared))
      .catch(() => setCleared([]));
  }, []);
  const next = STOPS.findIndex((s) => !(cleared ?? []).includes(s.id));
  const go = (s: Stop) => {
    if (!deck) return;
    const save = newSolo({ level: s.level, myDeck: deck.cards, myDeckName: deck.name, aiDeck: stopDeck(s.id), aiDeckName: `${REGIONS[s.id].name.replace(/^the /, "The ")}`, fastDraw: fastDraw || !!s.twist.fastDraw, caught, stop: s.id, twist: s.twist });
    saveSolo(save);
    onPlay(save);
  };
  return (
    <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-roadtrip">
      <p className="font-serif text-2xl leading-tight">Road trip</p>
      <p className="mt-1 text-sm text-muted">Eight stops across the country, each a local rival with a twist. Win one to keep one of its cryptids and open the next. Uses your deck from above.</p>
      <ol className="mt-3 space-y-2">
        {STOPS.map((s, i) => {
          const done = (cleared ?? []).includes(s.id);
          const open = cleared !== null && (done || i === next);
          return (
            <li key={s.id} className={"rounded-xl border px-3 py-2.5 " + (i === next ? "border-ink" : "border-line")} data-testid="sg-stop">
              <div className="flex items-start gap-3">
                <span className={"mt-0.5 grid size-7 shrink-0 place-items-center rounded-full " + (done ? "bg-[#2d4b37] text-white" : open ? "bg-ink text-bg" : "bg-elevated text-muted")}>
                  {done ? <Check className="size-4" /> : open ? <MapPin className="size-4" /> : <Lock className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {i + 1}. {s.title}
                  </span>
                  <span className="block text-xs text-muted">{s.blurb}</span>
                  {open ? (
                    <span className="mt-1 block text-xs">
                      <b>Twist:</b> {s.twist.line} Rival: {AI_LEVELS.find((l) => l.id === s.level)!.name}.
                    </span>
                  ) : null}
                </span>
                {open ? (
                  <button type="button" disabled={!deck} onClick={() => go(s)} className="h-9 shrink-0 rounded-full bg-ink px-3 text-sm text-bg disabled:opacity-40" data-testid="sg-stop-play">
                    {done ? "Again" : "Play"}
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {cleared?.length === STOPS.length ? <p className="mt-3 text-sm font-medium">Coast to coast. Every stop cleared.</p> : null}
    </section>
  );
}
