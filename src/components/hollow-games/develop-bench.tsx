/**
 * Developing a photo in the darkroom (lib/bounty.ts developPhoto), three ways:
 * - Quick: into the tray and out. No change.
 * - By eye: watch the print come up and pull it at the right moment. A little better.
 * - The full process: focus the enlarger, expose, develop, fix, wash. A little more, and done
 *   nearly perfectly it saves a blurry photo, only just.
 */
import { useEffect, useRef, useState } from "react";
import * as sfx from "@/lib/sfx";

export type DevelopMode = "quick" | "timing" | "full";
const INK = "#f1d9c9";
const btn = "h-12 rounded-full text-[15px] font-semibold";

/** The print coming up in the tray: pull it when it looks right (too soon: pale; too late: dark). */
function Tray({ url, ms, target, band, onDone, label }: { url: string; ms: number; target: number; band?: boolean; onDone: (score: number) => void; label: string }) {
  const [p, setP] = useState(0);
  const start = useRef(performance.now());
  const done = useRef(false);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (performance.now() - start.current) / ms);
      setP(t);
      if (t >= 1 && !done.current) {
        done.current = true;
        onDone(0);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ms, onDone]);
  const pull = () => {
    if (done.current) return;
    done.current = true;
    sfx.tap();
    onDone(Math.max(0, 1 - Math.abs(p - target) / 0.22));
  };
  // Pale at first, right around the target, dark past it.
  const bright = 2.6 - p * 2.3;
  return (
    <div className="grid gap-3">
      <div className="overflow-hidden rounded-md p-2.5" style={{ background: "#5a5040" }}>
        <img src={url} alt="" className="block w-full" style={{ filter: `brightness(${bright}) contrast(${0.3 + p * 0.9}) sepia(${0.5 - p * 0.4})`, opacity: 0.15 + Math.min(1, p * 1.4) * 0.85 }} />
      </div>
      <div className="relative h-3 overflow-hidden rounded-full" style={{ background: "#3a1c18" }} aria-hidden>
        {band ? <span className="absolute inset-y-0" style={{ left: `${(target - 0.12) * 100}%`, width: "24%", background: "#7a3a2a" }} /> : null}
        <span className="absolute inset-y-0 left-0" style={{ width: `${p * 100}%`, background: "#c9a99a" }} />
      </div>
      <button type="button" onClick={pull} className={btn} style={{ background: INK, color: "#2a1412" }}>
        {label}
      </button>
    </div>
  );
}

/** Focus the enlarger: slide until the grain is sharp. */
function Focus({ url, onDone }: { url: string; onDone: (score: number) => void }) {
  const [target] = useState(() => 25 + Math.random() * 50);
  const [v, setV] = useState(() => (Math.random() < 0.5 ? 5 : 95));
  const off = Math.abs(v - target);
  return (
    <div className="grid gap-3">
      <div className="overflow-hidden rounded-md p-2.5" style={{ background: "#5a5040" }}>
        <img src={url} alt="" className="block w-full" style={{ filter: `blur(${off / 7}px) grayscale(0.6)` }} />
      </div>
      <input type="range" min={0} max={100} value={v} onChange={(e) => setV(Number(e.target.value))} aria-label="Focus the enlarger" className="w-full accent-[#c9a99a]" />
      <button type="button" onClick={() => onDone(Math.max(0, 1 - off / 30))} className={btn} style={{ background: INK, color: "#2a1412" }}>
        That’s sharp
      </button>
    </div>
  );
}

/** Expose the paper: hold the light on for three seconds, counted in your head. */
function Expose({ onDone }: { onDone: (score: number) => void }) {
  const [down, setDown] = useState<number | null>(null);
  const end = () => {
    if (down == null) return;
    const held = (performance.now() - down) / 1000;
    setDown(null);
    onDone(Math.max(0, 1 - Math.abs(held - 3) / 2));
  };
  return (
    <div className="grid gap-3">
      <div className="grid aspect-[4/3] place-items-center rounded-md" style={{ background: down != null ? "#f4efe4" : "#1a0c0a", transition: "background .2s" }}>
        <span className="font-hand text-[26px]" style={{ color: down != null ? "#2a1412" : INK }}>
          {down != null ? "one… two… three…" : "Hold the light for three seconds"}
        </span>
      </div>
      <button type="button" onPointerDown={() => (sfx.tap(), setDown(performance.now()))} onPointerUp={end} onPointerLeave={end} className={btn + " select-none touch-none"} style={{ background: INK, color: "#2a1412" }}>
        Hold to expose
      </button>
    </div>
  );
}

/** Wash: three rinses. */
function Wash({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(0);
  return (
    <div className="grid gap-3">
      <p className="text-center text-[15px]" style={{ color: INK }}>
        Rinse it clean: {n} of 3
      </p>
      <button
        type="button"
        onClick={() => {
          sfx.swoosh();
          if (n + 1 >= 3) onDone();
          else setN(n + 1);
        }}
        className={btn}
        style={{ background: INK, color: "#2a1412" }}
      >
        Rinse
      </button>
    </div>
  );
}

const STEPS = ["Focus", "Expose", "Develop", "Fix", "Wash"] as const;

/** Pick how to develop it, then do it. Reports how well it went (0 to 1). */
export function DevelopBench({ url, blurry, onDeveloped }: { url: string; blurry: boolean; onDeveloped: (mode: DevelopMode, score: number) => void }) {
  const [mode, setMode] = useState<DevelopMode | null>(null);
  const [step, setStep] = useState(0);
  const scores = useRef<number[]>([]);
  const next = (s?: number) => {
    if (s != null) scores.current.push(s);
    if (step + 1 >= STEPS.length) {
      const avg = scores.current.reduce((a, b) => a + b, 0) / Math.max(1, scores.current.length);
      onDeveloped("full", avg);
    } else setStep(step + 1);
  };
  if (!mode)
    return (
      <div className="grid gap-2" role="group" aria-label="How to develop it">
        <p className="text-center font-serif text-[18px]" style={{ color: INK }}>
          How do you want to develop it?
        </p>
        {(
          [
            ["quick", "Quick develop", "In the tray and out. As it was shot."],
            ["timing", "Develop by eye", "Pull it from the developer at the right moment. A little better."],
            ["full", "The full process", `Focus, expose, develop, fix, wash. A little better still${blurry ? ", and done nearly perfectly it can save this blurry one, just" : ""}.`],
          ] as const
        ).map(([m, name, note]) => (
          <button key={m} type="button" onClick={() => (m === "quick" ? onDeveloped("quick", 0) : setMode(m))} className="rounded-xl px-3.5 py-2.5 text-left" style={{ background: "#3a1c18", color: INK }}>
            <span className="block text-[15px] font-semibold">{name}</span>
            <span className="block text-[12.5px]" style={{ color: "#c9a99a" }}>
              {note}
            </span>
          </button>
        ))}
      </div>
    );
  if (mode === "timing") return <Tray url={url} ms={6000} target={0.62} label="Pull it out" onDone={(s) => onDeveloped("timing", s)} />;
  return (
    <div className="grid gap-2">
      <ol aria-label="The full process" className="flex justify-between text-[12px]" style={{ color: "#c9a99a" }}>
        {STEPS.map((s, i) => (
          <li key={s} style={{ color: i === step ? INK : undefined, fontWeight: i === step ? 700 : 400 }} aria-current={i === step ? "step" : undefined}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      {step === 0 ? <Focus key="f" url={url} onDone={next} /> : null}
      {step === 1 ? <Expose key="e" onDone={next} /> : null}
      {step === 2 ? <Tray key="d" url={url} ms={6000} target={0.62} label="Into the stop bath" onDone={next} /> : null}
      {step === 3 ? <Tray key="x" url={url} ms={2600} target={0.5} band label="Out of the fixer" onDone={next} /> : null}
      {step === 4 ? <Wash key="w" onDone={() => next()} /> : null}
    </div>
  );
}
