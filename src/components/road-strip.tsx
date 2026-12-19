/**
 * The Long Road on the Hunt map (long-road/outdoor.ts): where the leg's headed next, how far, the gas
 * in the tank; tap for every stop. At a stakeout you're at, "Move on" if you'd rather not wait.
 */
import { useState } from "react";
import { Fuel, Route } from "lucide-react";
import { feetBetween } from "@/lib/cryptids";
import { STOP_INFO } from "@/lib/long-road/road";
import { MODES, nextStop, type OutLeg } from "@/lib/long-road/outdoor";

const away = (feet: number) => (feet < 500 ? `${Math.round(feet / 10) * 10} ft` : `${(feet / 5280).toFixed(1)} mi`);
const compass = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const deg = (Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
  return ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round(((deg + 360) % 360) / 45) % 8];
};

export function RoadStrip({ leg, at, onMoveOn, onEnd }: { leg: OutLeg; at: { lat: number; lon: number } | null; onMoveOn: () => void; onEnd: () => void }) {
  const [open, setOpen] = useState(false);
  const stop = nextStop(leg);
  const n = leg.stops.findIndex((s) => s === stop) + 1;
  const feet = stop && at ? feetBetween(at.lat, at.lon, stop.lat, stop.lon) : null;
  return (
    <section aria-label="Your Long Road leg" className="mt-2 rounded-xl border border-line bg-elevated px-3 py-2 text-[13.5px]">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <Route className="size-4 shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          {leg.done ? (
            "Leg done. Head home to develop and sell."
          ) : stop ? (
            <>
              <b>{n} of {leg.stops.length}:</b> {stop.name} ({STOP_INFO[stop.kind].name}
              {stop.sub ? ", stand-in" : ""}){stop.here ? " · you’re here" : feet != null ? ` · ${away(feet)} ${compass(at!, stop)}` : ""}
            </>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-1 font-semibold" aria-label={`${leg.gas} gallons of gas`}>
          <Fuel className="size-4" aria-hidden /> {leg.gas}
        </span>
      </button>
      {stop?.here && !stop.done ? (
        <div className="mt-1.5 flex items-center gap-2">
          <span className="min-w-0 flex-1 text-muted">{stop.line}</span>
          <button type="button" onClick={onMoveOn} className="h-9 shrink-0 rounded-full border border-line px-3 text-[13px]">
            Move on
          </button>
        </div>
      ) : null}
      {open ? (
        <div className="mt-2 grid gap-1.5">
          <ol className="grid gap-1">
            {leg.stops.map((s, i) => (
              <li key={s.id} className={"flex items-baseline gap-2 " + (s.done ? "text-muted line-through" : "")}>
                <span className="w-4 shrink-0 text-right">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  {s.name} <span className="text-muted">· {STOP_INFO[s.kind].name}{s.sub ? " (stand-in)" : ""}{s.creature && !s.done ? ` · ${s.creature}` : ""}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="text-[12px] text-muted">
            {MODES[leg.mode].name} · {leg.miles.toFixed(1)} mi so far. Every stop takes a gallon; {MODES[leg.mode].note.split(":")[0].toLowerCase().includes("drive") ? "miles driven" : "miles covered"} fill the tank. Nothing works above 15 mph.
          </p>
          <button type="button" onClick={onEnd} className="h-9 justify-self-start rounded-full border border-line px-3 text-[13px]">
            {leg.done ? "Clear the leg" : "End this leg"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
