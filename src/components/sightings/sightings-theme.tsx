// The look of SIGHTINGS away from the cards themselves: a night table lit by a lantern. The light
// follows the Clock (a pale wash by Day, amber at Dusk, a cold moonlit pool at Night), so the hour
// that decides Fit is something you see, not just read.
import { Eye, Moon, Sun, Sunset } from "lucide-react";
import type { Hour } from "@/lib/sightings/cards";
import { PROOF_TO_WIN } from "@/lib/sightings/rules";
import { CardPic } from "@/components/sightings/sightings-card";

export const SG = {
  table: "#142019",
  edge: "#0a120d",
  brass: "#d8b86a",
  bone: "#efe4c8",
  ember: "#c2553a",
  mist: "#9fb39a",
};

const LIGHT: Record<Hour, string> = {
  day: "radial-gradient(120% 70% at 50% 45%, rgba(239,228,200,0.20), rgba(239,228,200,0.05) 55%, transparent 80%)",
  dusk: "radial-gradient(110% 65% at 50% 47%, rgba(226,150,72,0.30), rgba(176,92,50,0.10) 50%, transparent 78%)",
  night: "radial-gradient(90% 55% at 50% 47%, rgba(150,178,214,0.20), rgba(70,95,140,0.08) 50%, transparent 75%)",
};

/** The table: spruce felt, a vignette, pines along the far edge, and the Clock's light. */
export function TableLight({ hour, className = "" }: { hour: Hour | null; className?: string }) {
  return (
    <div aria-hidden="true" className={"pointer-events-none absolute inset-0 overflow-hidden " + className} style={{ background: `radial-gradient(140% 100% at 50% 50%, ${SG.table} 45%, ${SG.edge} 100%)` }}>
      <Pines className="absolute inset-x-0 top-0 h-28 w-full opacity-60 [mask-image:linear-gradient(to_bottom,black_55%,transparent)]" />
      {(["day", "dusk", "night"] as const).map((h) => (
        <div key={h} className="absolute inset-0 transition-opacity duration-[1400ms] motion-reduce:transition-none" style={{ background: LIGHT[h], opacity: hour === h ? 1 : 0 }} />
      ))}
    </div>
  );
}

/** A ragged line of pines (the far side of the clearing). */
export function Pines({ className = "" }: { className?: string }) {
  const trees = [
    [0, 46], [7, 62], [13, 40], [19, 70], [26, 52], [33, 66], [39, 44], [46, 74], [53, 50], [59, 64], [66, 42], [72, 68], [79, 54], [85, 72], [92, 46], [99, 60],
  ];
  return (
    <svg viewBox="0 0 100 80" preserveAspectRatio="none" className={className}>
      <g fill={SG.edge}>
        {trees.map(([x, h], i) => {
          // Standing on the band's bottom edge, tip up.
          const y = (f: number) => 80 - h * f;
          return <path key={i} d={`M${x - 4.5} 80 L${x - 3.2} ${y(0.35)} L${x - 4.2} ${y(0.35)} L${x - 2.4} ${y(0.65)} L${x - 3.2} ${y(0.65)} L${x} ${y(1)} L${x + 3.2} ${y(0.65)} L${x + 2.4} ${y(0.65)} L${x + 4.2} ${y(0.35)} L${x + 3.2} ${y(0.35)} L${x + 4.5} 80 Z`} />;
        })}
      </g>
    </svg>
  );
}

/** Proof: five eyes, open and lit as Sightings come in. */
export function ProofEyes({ n, label, size = 14, beat }: { n: number; label: string; size?: number; beat?: "up" | "down" }) {
  return (
    <span className={"flex items-center gap-[3px] rounded-full" + (beat ? ` sg-proof-beat sg-proof-${beat}` : "")} aria-label={`${label}: ${n} of ${PROOF_TO_WIN} Proof`} data-proof={n}>
      {Array.from({ length: PROOF_TO_WIN }, (_, i) => (
        <Eye key={i} aria-hidden="true" style={{ width: size, height: size, color: i < n ? SG.brass : "rgba(239,228,200,0.28)", filter: i < n ? `drop-shadow(0 0 4px ${SG.brass})` : undefined }} strokeWidth={i < n ? 2.4 : 1.6} />
      ))}
    </span>
  );
}

export function HourIcon({ hour, className = "size-4" }: { hour: Hour; className?: string }) {
  const Icon = hour === "day" ? Sun : hour === "dusk" ? Sunset : Moon;
  return <Icon className={className} aria-hidden="true" />;
}

/** A deck on the table: a short stack of backs, or an empty spot waiting for one. */
export function DeckStack({ ready, width = 46, face }: { ready: boolean; width?: number; face?: string }) {
  const h = width * 1.4;
  if (!ready)
    return (
      <span className="relative block shrink-0 rounded-[7%/5%] border border-dashed" style={{ width, height: h, borderColor: "rgba(239,228,200,0.28)" }}>
        <span className="absolute inset-0 grid place-items-center text-lg" style={{ color: "rgba(239,228,200,0.35)" }}>
          ?
        </span>
      </span>
    );
  return (
    <span className="relative block shrink-0" style={{ width: width + 6, height: h + 6 }}>
      {[6, 3].map((o) => (
        <span key={o} className="absolute rounded-[7%/5%] border border-black/40" style={{ left: o, top: o, width, height: h, background: "#1d3024" }} />
      ))}
      <span className="absolute top-0 left-0 rounded-[7%/5%] shadow-[0_4px_10px_rgba(0,0,0,0.5)]">
        <CardPic id={face ?? "back"} width={width} />
      </span>
    </span>
  );
}

/** Three cards held in a loose fan (a deck's best cryptids). */
export function Fan({ ids, width = 54 }: { ids: string[]; width?: number }) {
  const shown = ids.slice(0, 3);
  const angles = shown.length === 3 ? [-10, 0, 10] : shown.length === 2 ? [-6, 6] : [0];
  return (
    <span className="relative block shrink-0" style={{ width: width * 2.25, height: width * 1.6 }}>
      {shown.map((id, i) => (
        <span
          key={id + i}
          className="absolute bottom-0 left-1/2 origin-bottom shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
          style={{ transform: `translateX(-50%) translateX(${(i - (shown.length - 1) / 2) * width * 0.42}px) rotate(${angles[i]}deg)`, zIndex: i === 1 ? 2 : 1 }}
        >
          <CardPic id={id} width={width} />
        </span>
      ))}
    </span>
  );
}
