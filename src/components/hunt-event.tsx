/**
 * The seasonal event on the hunt card (src/lib/hunt-events.ts): a chip with how far along you are,
 * and a sheet with what it's about, what counts, and what it gives. Hanukkah shows a menorah with a
 * candle lit for each night you caught something after dark.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { EventStatus } from "@/lib/hunt-events-api";
import { StickerArt } from "@/components/chat-stickers";
import { useBackClose } from "@/lib/sheet-back";
import { useSettings } from "@/lib/atlas-settings";
import { YouMarkerFace } from "@/components/you-marker-face";
import { stickerInfo } from "@/lib/stickers";

let cached: EventStatus | null = null;
const listeners = new Set<(s: EventStatus) => void>();

/** Ask again (after a catch, say): progress and anything just earned. */
export async function refreshHuntEvent() {
  try {
    const { huntEventStatus } = await import("@/lib/hunt-events-api");
    const next = await huntEventStatus();
    cached = next;
    // Earned things show in the sticker tray and the map-character picker straight away.
    try {
      localStorage.setItem("event-unlocks", JSON.stringify(next.unlocks));
    } catch {
      /* not kept */
    }
    listeners.forEach((fn) => fn(next));
    return next;
  } catch {
    return null;
  }
}

export function useHuntEvent() {
  const [status, setStatus] = useState<EventStatus | null>(cached);
  useEffect(() => {
    listeners.add(setStatus);
    void refreshHuntEvent();
    const timer = window.setInterval(() => void refreshHuntEvent(), 120_000);
    return () => {
      listeners.delete(setStatus);
      window.clearInterval(timer);
    };
  }, []);
  return status;
}

const daysLeft = (end: number) => {
  const d = Math.ceil((end - Date.now()) / 86_400_000);
  return d <= 1 ? "last day" : `${d} days left`;
};

export function EventChip({ status, onOpen }: { status: EventStatus | null; onOpen: () => void }) {
  const ev = status?.now;
  if (!ev) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${ev.name}: ${ev.count} of ${ev.need}`}
      className="flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap"
      style={{ background: ev.tint, color: ev.ink }}
    >
      <span aria-hidden>{ev.emoji}</span>
      {ev.name} · {Math.min(ev.count, ev.need)}/{ev.need}
    </button>
  );
}

/** Nine candles: the shamash in the middle, a little higher, and the eight nights. */
export function Menorah({ nights, tonight, ink }: { nights: number[]; tonight: number | null; ink: string }) {
  const lit = new Set(nights);
  // Left to right on the menorah; candles are added right to left, so night 1 is the far right.
  const xs = [20, 40, 60, 80, 120, 140, 160, 180];
  const nightAt = (i: number) => 7 - i;
  return (
    <svg viewBox="0 0 200 130" className="mx-auto block w-full max-w-[18rem]" role="img" aria-label={`${nights.length} of 8 candles lit`}>
      <path d="M100 118 V70 M70 118 h60 M20 70 Q20 100 100 100 Q180 100 180 70 M40 70 Q40 92 100 92 Q160 92 160 70 M60 70 Q60 84 100 84 Q140 84 140 70 M80 70 Q80 76 100 76 Q120 76 120 70" fill="none" stroke={ink} strokeWidth={4} strokeLinecap="round" opacity={0.9} />
      {xs.map((x, i) => {
        const n = nightAt(i);
        const on = lit.has(n);
        const now = tonight === n && !on;
        return (
          <g key={x}>
            <rect x={x - 4} y={44} width={8} height={26} rx={2} fill={on ? "#f6f0e2" : "#f6f0e255"} stroke={now ? "#f6e7a8" : "none"} strokeWidth={2} />
            {on ? <path d={`M${x} 30 C${x - 6} 38 ${x - 4} 44 ${x} 44 C${x + 4} 44 ${x + 6} 38 ${x} 30 Z`} fill="#ffcf4a" stroke="#ff8a1e" strokeWidth={1.5} /> : null}
          </g>
        );
      })}
      {/* The shamash, which lights the others. */}
      <rect x={96} y={34} width={8} height={36} rx={2} fill="#f6f0e2" />
      <path d="M100 18 C94 26 96 34 100 34 C104 34 106 26 100 18 Z" fill="#ffcf4a" stroke="#ff8a1e" strokeWidth={1.5} />
    </svg>
  );
}

export function EventSheet({ status, onClose }: { status: EventStatus; onClose: () => void }) {
  useBackClose(onClose);
  const ev = status.now;
  const icon = useSettings((s) => s.markerIcon);
  const color = useSettings((s) => s.markerColor);
  if (!ev) return null;
  const candles = ev.id === "hanukkah";
  return createPortal(
    <div role="dialog" aria-label={ev.name} className="journal hollow-paper fixed inset-0 z-[70] flex items-end justify-center bg-black/50 px-3 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={onClose}>
      <div className="w-full max-w-md overflow-hidden rounded-card shadow-xl" style={{ background: ev.tint, color: ev.ink }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 p-4 pb-2">
          <span className="text-3xl" aria-hidden>
            {ev.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-[0.18em] uppercase opacity-70">Event · {daysLeft(ev.end)}</p>
            <h2 className="font-serif text-2xl leading-tight">{ev.name}</h2>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center rounded-full" style={{ background: `${ev.ink}18` }}>
            <X className="size-4" />
          </button>
        </div>
        <p className="px-4 text-[15px] leading-snug">{ev.line}</p>
        {candles ? (
          <div className="mt-3 px-4">
            <Menorah nights={ev.nights} tonight={ev.tonight} ink={ev.ink} />
            <p className="mt-1 text-center text-sm">
              {ev.count} of 8 candles lit
              {ev.tonight != null && !ev.nights.includes(ev.tonight) ? ` · tonight's is night ${ev.tonight + 1}: catch something after dark` : ""}
            </p>
          </div>
        ) : (
          <div className="mt-3 px-4">
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-semibold">{ev.goal}</span>
              <span className="tabular-nums">
                {Math.min(ev.count, ev.need)} / {ev.need}
              </span>
            </div>
            <span className="mt-1.5 block h-2.5 overflow-hidden rounded-full" style={{ background: `${ev.ink}22` }}>
              <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (ev.count / ev.need) * 100)}%`, background: ev.ink }} />
            </span>
          </div>
        )}
        <div className="mt-4 grid gap-2 px-4 pb-5">
          <p className="text-[11px] font-semibold tracking-[0.18em] uppercase opacity-70">Only during {ev.name}</p>
          {ev.rewards.map((r) => (
            <div key={r.at} className="flex items-center gap-3 rounded-xl p-2" style={{ background: `${ev.ink}12` }}>
              <span className={r.got ? "" : "opacity-50 grayscale"}>{r.sticker ? <StickerArt id={r.sticker} size={56} still icon={icon} color={color} /> : null}</span>
              {r.icon ? (
                <span className={r.got ? "" : "opacity-50 grayscale"}>
                  <YouMarkerFace icon={r.icon} color={color} size={48} />
                </span>
              ) : null}
              <span className="min-w-0 flex-1 text-sm leading-snug">
                <b>{r.sticker ? stickerInfo(r.sticker)?.label : ""}</b> sticker{r.icon ? " and a map character" : ""}
                <span className="block text-xs opacity-75">{r.got ? "Yours to keep." : candles ? `Light ${r.at} candles.` : `At ${r.at}.`}</span>
              </span>
              {r.got ? <span className="text-lg" aria-label="Earned">✓</span> : null}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
