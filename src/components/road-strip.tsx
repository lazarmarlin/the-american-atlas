/**
 * The Long Road on the Hunt map (long-road/outdoor.ts): where the leg's headed next, how far, the gas
 * in the tank; tap for every stop. At a stakeout you're at, "Move on" if you'd rather not wait.
 */
import { useState } from "react";
import { saveLeg } from "@/lib/long-road/outdoor";
import { Check, Fuel, Route } from "lucide-react";
import { feetBetween } from "@/lib/cryptids";
import { STOP_INFO } from "@/lib/long-road/road";
import { MODES, nextStop, type OutLeg } from "@/lib/long-road/outdoor";
import { keepStrange, REAL_STRANGE, strangeJournal, type RealStrange } from "@/lib/long-road/strange-real";
import * as sfx from "@/lib/sfx";

const away = (feet: number) => (feet < 500 ? `${Math.round(feet / 10) * 10} ft` : `${(feet / 5280).toFixed(1)} mi`);
const compass = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const deg = (Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
  return ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round(((deg + 360) % 360) / 45) % 8];
};

/** What a stop asks of you, in a few words. */
function needs(s: OutLeg["stops"][number]) {
  switch (s.kind) {
    case "stakeout":
    case "haunt":
    case "landmark":
      return s.creature ? `Get there, then catch the ${s.creature}` : "Get there and look around";
    case "lookout":
      return "Just get there: nothing to catch";
    case "diner":
      return "Just get there: coffee and the gossip";
    case "shop":
      return "Get there to fill up the tank";
    case "witness":
      return "Get there and hear what they saw";
    case "trailhead":
      return "Get there and leave a snack";
    default:
      return "Just get there";
  }
}

export function RoadStrip({ leg, at, onMoveOn, onEnd, onStakeout }: { leg: OutLeg; at: { lat: number; lon: number } | null; onMoveOn: () => void; onEnd: () => void; onStakeout?: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const share = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { shareLeg } = await import("@/lib/long-road/shared");
      const s = await shareLeg({ data: { stops: leg.stops, mode: leg.mode, gas: leg.gas } });
      saveLeg({ ...leg, gas: s.gas, shared: { id: s.id, code: s.code, with: s.with } });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't share it.");
    } finally {
      setBusy(false);
    }
  };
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
      {stop && !stop.here && !leg.done ? (
        <p className="mt-1 text-[12.5px] text-muted">
          {needs(stop)}. {leg.gas < 1 ? "It takes a gallon to check in, and the tank’s empty: keep moving to fill it." : "It takes a gallon when you get there."}
        </p>
      ) : null}
      {stop?.here && !stop.done ? (
        <div className="mt-1.5 flex items-center gap-2">
          <span className="min-w-0 flex-1 text-muted">
            {stop.game === "won" ? "You won the stakeout: it holds still for you." : stop.game === "lost" ? "You lost the stakeout: it's skittish." : stop.line}
          </span>
          {onStakeout && !stop.game && (stop.kind === "stakeout" || stop.kind === "haunt" || stop.kind === "landmark") && stop.creature ? (
            <button type="button" onClick={onStakeout} className="h-9 shrink-0 rounded-full bg-ink px-3 text-[13px] font-semibold text-bg">
              {stop.legend ? "The legend: stake it out" : "Stake it out"}
            </button>
          ) : null}
          <button type="button" onClick={onMoveOn} className="h-9 shrink-0 rounded-full border border-line px-3 text-[13px]">
            Move on
          </button>
        </div>
      ) : null}
      {open ? (
        <div className="mt-2 grid gap-1.5">
          <ol className="grid gap-1" aria-label="The stops">
            {leg.stops.map((s, i) => {
              const now = s === stop;
              return (
                <li key={s.id} className={"flex items-start gap-2 " + (s.done ? "text-muted" : "")} aria-current={now ? "step" : undefined}>
                  <span className={"mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold " + (s.done ? "bg-[#3f5a3c] text-white" : now ? "bg-accent text-white" : "border border-line")}>
                    {s.done ? <Check className="size-3.5" aria-label="Done" /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className={now ? "font-semibold" : ""}>{s.name}</span> <span className="text-muted">· {STOP_INFO[s.kind].name}{s.sub ? " (stand-in)" : ""}</span>
                    <span className="block text-[12px] text-muted">{s.done ? s.line || "Done" : needs(s)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="text-[12px] text-muted">
            {MODES[leg.mode].name} · {leg.miles.toFixed(1)} mi so far. Every stop takes a gallon; {MODES[leg.mode].note.split(":")[0].toLowerCase().includes("drive") ? "miles driven" : "miles covered"} fill the tank. Nothing works above 15 mph.
          </p>
          {leg.shared ? (
            <p className="rounded-lg bg-surface px-2.5 py-2 text-[13px]" aria-label="Walking it with friends">
              {leg.shared.with.length ? <>With {leg.shared.with.join(" and ")}, one tank between you. </> : "No one’s joined yet. "}
              Leg code <b className="font-mono tracking-wider">{leg.shared.code}</b>: a friend enters it at the truck stop. At the landmark, gather for a team shot.
            </p>
          ) : !leg.done ? (
            <button type="button" disabled={busy} onClick={() => void share()} className="h-9 justify-self-start rounded-full border border-accent px-3 text-[13px] font-semibold text-accent disabled:opacity-50">
              {busy ? "Sharing…" : "Bring a friend"}
            </button>
          ) : null}
          {err ? <p className="text-[12px] text-accent">{err}</p> : null}
          {strangeJournal().length ? (
            <details className="text-[12.5px]">
              <summary className="cursor-pointer">Strange things you’ve seen ({strangeJournal().length})</summary>
              <ul className="mt-1 grid gap-0.5 text-muted">
                {strangeJournal().slice(0, 10).map((j) => (
                  <li key={j.at}>
                    {REAL_STRANGE.find((e) => e.id === j.id)?.title ?? j.id} · {j.how === "looked" ? "looked into it" : "photographed"}, {new Date(j.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <button type="button" onClick={onEnd} className="h-9 justify-self-start rounded-full border border-line px-3 text-[13px]">
            {leg.done ? "Clear the leg" : "End this leg"}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** A strange event on the road: what you see, what really happened, and what you do about it. */
export function StrangeCard({ event, leg, onDone }: { event: RealStrange; leg: OutLeg; onDone: () => void }) {
  const [said, setSaid] = useState<string | null>(null);
  const look = async () => {
    if (leg.shared) {
      const { legGas } = await import("@/lib/long-road/shared");
      const r = await legGas({ data: { id: leg.shared.id, spend: true } }).catch(() => ({ gas: leg.gas, spent: false }));
      if (!r.spent) return setSaid("Not enough gas to go look. Maybe on the way back.");
      saveLeg({ ...leg, gas: r.gas });
    } else {
      if (leg.gas < 1) return setSaid("Not enough gas to go look. Maybe on the way back.");
      saveLeg({ ...leg, gas: leg.gas - 1 });
    }
    keepStrange(event.id, "looked");
    sfx.eerie();
    setSaid("You go and look. It’s in your field journal now, every detail.");
  };
  const photo = async () => {
    const { takeShot } = await import("@/lib/hunt-wallet");
    if (!(await takeShot())) return setSaid("Out of film.");
    keepStrange(event.id, "photo");
    sfx.shutter();
    setSaid("Click. A strange one for the field journal.");
  };
  return (
    <section aria-label="Something strange" className="mt-2 grid gap-2 rounded-xl border-2 border-ink bg-elevated p-3 text-[13.5px]">
      <p className="font-serif text-[17px] font-semibold">{event.title}</p>
      <p>{event.scene}</p>
      <p className="rounded-lg bg-surface px-2.5 py-2 text-[12.5px] text-muted">{event.card}</p>
      {said ? (
        <>
          <p role="status">{said}</p>
          <button type="button" onClick={onDone} className="h-9 justify-self-start rounded-full border border-line px-3 text-[13px]">
            Carry on
          </button>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void look()} className="h-9 rounded-full bg-ink px-3 text-[13px] font-semibold text-bg">
            Look into it (1 gallon)
          </button>
          <button type="button" onClick={() => void photo()} className="h-9 rounded-full border border-ink px-3 text-[13px] font-semibold">
            Photograph it
          </button>
          <button type="button" onClick={onDone} className="h-9 rounded-full px-3 text-[13px] text-muted underline underline-offset-2">
            Keep going
          </button>
        </div>
      )}
    </section>
  );
}
