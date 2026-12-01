/**
 * Night recordings: record the night at the hunt spot you're at (a parabolic mic, after dark),
 * hear the tape, and sell recordings (Money tab). The server decides what's on the tape.
 */
import { useEffect, useState } from "react";
import { Mic, Play, Square } from "lucide-react";
import { creatureById, type HuntSpot } from "@/lib/cryptids";
import type { Recording } from "@/lib/hunt";
import { useWallet } from "@/lib/hunt-wallet";
import { isNight, money } from "@/lib/photo-market";
import { playNight } from "@/lib/night-sound";
import { sunHour } from "@/lib/cryptids";

const heard = (kind: string | null) => {
  const c = kind ? creatureById.get(kind) : null;
  return c ? `Something on the tape. It sounds like a ${c.name}.` : "Only crickets and wind this time.";
};

/** On the hunt card, at a spot after dark, with a mic. */
export function NightRecorder({ spot, tile, fix, preview }: { spot: HuntSpot; tile: string; fix: { lat: number; lon: number; accuracy?: number | null }; preview: boolean }) {
  const hasMic = useWallet((s) => s.wallet?.kit.includes("mic") ?? false);
  const [state, setState] = useState<"idle" | "recording" | "done">("idle");
  const [line, setLine] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    setState("idle");
    setLine(null);
  }, [spot]);
  if (!hasMic || !/^\d+\/\d+$/.test(tile) || !isNight(sunHour(Date.now(), spot[4]))) return null;
  async function record() {
    setLine(null);
    try {
      const { recordNight } = await import("@/lib/hunt");
      const r = await recordNight({ data: { spot: spot[0], tile, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy ?? null, preview } });
      setState("recording");
      setLeft(8);
      const stop = playNight(r.id, r.kind ? (creatureById.get(r.kind)?.body ?? null) : null);
      let n = 8;
      const t = window.setInterval(() => {
        n -= 1;
        setLeft(n);
        if (n <= 0) {
          window.clearInterval(t);
          stop();
          setState("done");
          setLine(`${heard(r.kind)} It's in your recordings (bag, Money).`);
        }
      }, 1000);
    } catch (e) {
      setLine(e instanceof Error ? e.message : "The mic picked up nothing but static.");
    }
  }
  return (
    <div className="mt-3 flex items-center gap-3 rounded-xl bg-elevated p-2">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface">
        <Mic className={"size-5 " + (state === "recording" ? "animate-pulse text-accent" : "")} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium">{state === "recording" ? `Recording… ${left}s` : "Record the night"}</p>
        <p className="text-xs text-muted">{line ?? "Point the mic at the dark and listen."}</p>
      </div>
      {state === "idle" ? (
        <button type="button" onClick={() => void record()} className="h-11 shrink-0 rounded-full border border-ink px-4 text-sm font-semibold">
          Record
        </button>
      ) : null}
    </div>
  );
}

/** The Money tab's recordings: play them, sell them. */
export function NightRecordings() {
  const [list, setList] = useState<Recording[] | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [stopFn, setStopFn] = useState<(() => void) | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = () =>
    void import("@/lib/hunt")
      .then(({ myRecordings }) => myRecordings())
      .then(setList)
      .catch(() => setList([]));
  useEffect(load, []);
  useEffect(() => () => stopFn?.(), [stopFn]);
  if (!list?.length) return null;
  function play(r: Recording) {
    stopFn?.();
    if (playing === r.id) {
      setPlaying(null);
      setStopFn(null);
      return;
    }
    const stop = playNight(r.id, r.kind ? (creatureById.get(r.kind)?.body ?? null) : null);
    setPlaying(r.id);
    setStopFn(() => stop);
    window.setTimeout(() => setPlaying((p) => (p === r.id ? null : p)), 8500);
  }
  async function sell(r: Recording, to: "bureau" | "radio") {
    setNote(null);
    try {
      const { sellRecording } = await import("@/lib/hunt");
      const res = await sellRecording({ data: { id: r.id, to } });
      setNote(`Sold to ${res.to} for ${money(res.amount)}.`);
      void import("@/lib/hunt-wallet").then(({ loadWallet }) => loadWallet());
      load();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't go through.");
    }
  }
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Night recordings</p>
      <ul className="mt-1 divide-y divide-line">
        {list.map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-2">
            <button type="button" aria-label={playing === r.id ? "Stop" : "Play"} onClick={() => play(r)} className="grid size-9 shrink-0 place-items-center rounded-full border border-line">
              {playing === r.id ? <Square className="size-4" /> : <Play className="size-4" />}
            </button>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{r.kind ? `Sounds like a ${creatureById.get(r.kind)?.name ?? "something"}` : "Crickets and wind"}</span>
              <span className="block truncate text-xs text-faint">
                {r.spotName || "A hunt spot"} · {new Date(r.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                {r.sold ? ` · sold to ${r.sold.to} (${money(r.sold.amount)})` : ""}
              </span>
            </span>
            {!r.sold ? (
              <span className="flex shrink-0 gap-1">
                {r.radio ? (
                  <button type="button" onClick={() => void sell(r, "radio")} className="h-9 rounded-lg border border-ink px-2 text-xs font-semibold" title="The Midnight Caller (one a night)">
                    📻 {money(r.radio)}
                  </button>
                ) : null}
                <button type="button" onClick={() => void sell(r, "bureau")} className="h-9 rounded-lg border border-line px-2 text-xs">
                  {money(r.price)}
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {note ? <p className="mt-1 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
    </div>
  );
}
