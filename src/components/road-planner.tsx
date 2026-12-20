/**
 * Planning a Long Road leg outside (long-road/outdoor.ts), from town: on foot, by bike or by car, the
 * leg built from the real places around you, the landmark's cryptid held for you, then out the door.
 * Or the slow way, from home.
 */
import { useBackClose } from "@/lib/sheet-back";
import { useMemo, useState } from "react";
import { Bike, Car, Footprints } from "lucide-react";
import { nearbyNow } from "@/lib/hunt-local";
import { MODES, planLeg, saveLeg, type Mode } from "@/lib/long-road/outdoor";
import { STOP_INFO } from "@/lib/long-road/road";
import * as sfx from "@/lib/sfx";
import { useTrailCams } from "@/lib/trail-cams";
import { creatureById } from "@/lib/cryptids";

const ICON = { foot: Footprints, bike: Bike, car: Car } as const;

export function RoadPlanner({ onStart, onHome, onClose }: { onStart: () => void; onHome: () => void; onClose: () => void }) {
  // Back (the phone's back swipe) closes the planner, not the room or the town under it.
  useBackClose(onClose);
  const [mode, setMode] = useState<Mode>("foot");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [joinErr, setJoinErr] = useState<string | null>(null);
  const join = async () => {
    setBusy(true);
    setJoinErr(null);
    try {
      const { joinLeg } = await import("@/lib/long-road/shared");
      const s = await joinLeg({ data: { code } });
      saveLeg({ v: 1, id: `leg-${s.id}`, mode: s.mode, made: Date.now(), stops: s.stops.map((x) => ({ ...x, here: undefined, done: undefined, line: undefined })), gas: s.gas, miles: 0, milesPaid: 0, log: [], shared: { id: s.id, code: s.code, with: s.with } });
      sfx.drive();
      onStart();
    } catch (e) {
      setJoinErr(e instanceof Error ? e.message : "Couldn't join that leg.");
    } finally {
      setBusy(false);
    }
  };
  const near = nearbyNow();
  const camState = useTrailCams();
  const plan = useMemo(() => {
    if (!near) return { why: "Open the Hunt map for a minute first, so the road knows what’s around you." };
    const h = new Date().getHours();
    // A trail cam that's caught something you haven't seen: a stop, and a lead.
    const cams = (camState?.cams ?? []).map((c) => {
      const s = c.sightings.find((x) => !x.seen);
      return { n: c.n, lat: c.lat, lon: c.lon, caught: s ? (creatureById.get(s.kind)?.name ?? "something") : null };
    });
    return planLeg(mode, near.at, near.spots, near.supplies, h >= 18 || h < 6, cams);
  }, [near, mode, camState]);
  const start = async () => {
    if ("why" in plan) return;
    setBusy(true);
    // The landmark's cryptid waits for you (one hold at a time; fine if you've used yours).
    const lm = plan.stops[plan.stops.length - 1]!;
    if (lm.spot && lm.tile) await import("@/lib/hunt").then((m) => m.holdCryptid({ data: { tile: lm.tile!, spot: lm.spot! } })).catch(() => {});
    saveLeg(plan);
    sfx.drive();
    setBusy(false);
    onStart();
  };
  return (
    <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/45" onClick={onClose}>
      <section role="dialog" aria-label="Plan a leg" onClick={(e) => e.stopPropagation()} className="max-h-[88%] overflow-y-auto rounded-t-[26px] bg-[#f5eede] px-[18px] pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[#2a2620]">
        <h2 className="font-serif text-[26px] font-semibold">The Long Road</h2>
        <p className="mt-1 text-[14px] text-[#6b6455]">One leg is one outing: real places near you, a gallon of gas a stop, and a landmark at the end.</p>
        <div role="radiogroup" aria-label="How you’re getting around" className="mt-3 grid grid-cols-3 gap-2">
          {(Object.keys(MODES) as Mode[]).map((m) => {
            const I = ICON[m];
            return (
              <button key={m} type="button" role="radio" aria-checked={m === mode} onClick={() => setMode(m)} className="flex h-16 flex-col items-center justify-center gap-1 rounded-xl border-2 text-[13px] font-semibold" style={{ borderColor: "#2a2620", background: m === mode ? "#2a2620" : "#fbf7ee", color: m === mode ? "#f5eede" : "#2a2620" }}>
                <I className="size-5" aria-hidden /> {MODES[m].name}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[13px] text-[#6b6455]">{MODES[mode].note}</p>
        {"why" in plan ? (
          <p role="status" className="mt-4 rounded-xl bg-[#fbf7ee] px-3 py-3 text-[14px]">
            {plan.why}
          </p>
        ) : (
          <ol aria-label="Tonight’s leg" className="mt-4 grid gap-1.5">
            {plan.stops.map((s, i) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl bg-[#fbf7ee] px-3 py-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#2a2620] text-[13px] font-bold text-[#f5eede]">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{s.name}</span>
                  <span className="block truncate text-[12.5px] text-[#6b6455]">
                    {STOP_INFO[s.kind].name}
                    {s.sub ? " (a stand-in)" : ""}
                    {s.creature ? ` · ${s.creature} is out` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
        {"why" in plan ? null : <p className="mt-2 text-[12.5px] text-[#6b6455]">The leg is saved on your phone, so the road keeps working without a signal (catches send once you have one).</p>}
        <div className="mt-4 grid gap-2">
          <button type="button" disabled={busy || "why" in plan} onClick={() => void start()} className="h-[52px] rounded-full bg-[#e23d2b] text-[16px] font-semibold text-[#1a0d0a] disabled:opacity-45">
            {busy ? "Gassing up…" : `Start the leg, ${MODES[mode].free} ${MODES[mode].free === 1 ? "gallon" : "gallons"} in the tank`}
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void join();
            }}
            className="flex gap-2"
          >
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="A friend’s leg code" aria-label="A friend’s leg code" maxLength={8} className="h-11 min-w-0 flex-1 rounded-full border border-[#2a2620] bg-[#fbf7ee] px-4 font-mono text-[15px] tracking-wider uppercase" />
            <button type="submit" disabled={busy || code.length < 6} className="h-11 shrink-0 rounded-full bg-[#2a2620] px-4 text-[14px] font-semibold text-[#f5eede] disabled:opacity-45">
              Join their leg
            </button>
          </form>
          {joinErr ? <p role="status" className="text-[13px] text-[#8a3b2e]">{joinErr}</p> : null}
          <button type="button" onClick={onHome} className="h-11 rounded-full border border-[#2a2620] text-[14px] font-semibold">
            Play from home instead (slow)
          </button>
        </div>
      </section>
    </div>
  );
}
