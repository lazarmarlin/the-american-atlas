/**
 * Developing a photo in the darkroom (lib/bounty.ts developPhoto), three ways:
 * - Quick: into the tray and out. No change.
 * - By eye: watch the print come up in the developer and pull it at the right moment. A little better.
 * - The full process, by hand under the red safelight: focus the enlarger with the grain focuser,
 *   read a test strip, expose for that long, slide the paper into the developer and rock the tray,
 *   stop, fix, wash it under the tap, and hang it on the line. A little more, and done nearly
 *   perfectly it saves a blurry photo, only just.
 * Every step works by touch (drag, hold, swipe) and has a button for the same thing.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import * as sfx from "@/lib/sfx";

export type DevelopMode = "quick" | "timing" | "full";
const INK = "#f1d9c9";
const SOFT = "#c9a99a";
const btn = "h-12 rounded-full text-[15px] font-semibold select-none";
const solid: CSSProperties = { background: INK, color: "#2a1412" };
const ghost: CSSProperties = { border: `1.5px solid ${INK}66`, color: INK };
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** A step's frame: the bench under the safelight, with a line of what to do. */
function Bench({ say, children }: { say: string; children: ReactNode }) {
  return (
    <div className="grid gap-3">
      <p className="text-center font-hand text-[22px] leading-tight" style={{ color: INK }}>
        {say}
      </p>
      {children}
    </div>
  );
}

/** How the print looks after `p` (0 to 1) in the developer: blank, coming up, right, too dark. */
const devFilter = (p: number) => `brightness(${2.6 - p * 2.3}) contrast(${0.3 + p * 0.9}) sepia(${0.5 - p * 0.4})`;

/**
 * A tray of chemistry with the print in it: the liquid catches the safelight, ripples when it's
 * rocked, and the tray tilts with the rocking.
 */
function TrayView({ url, label, filter, opacity, tilt, blotch, wet = true, children }: { url: string; label: string; filter?: string; opacity?: number; tilt: number; blotch?: number; wet?: boolean; children?: ReactNode }) {
  return (
    <div className="relative rounded-[14px] p-3 pb-6" style={{ background: "linear-gradient(#1e2a2a, #0f1717)", boxShadow: "inset 0 0 0 3px #304040, 0 8px 18px rgba(0,0,0,.45)", transform: `perspective(700px) rotateX(18deg) rotateZ(${tilt}deg)`, transition: "transform .35s ease-in-out" }}>
      <span className="absolute bottom-1 left-3 text-[11px] font-semibold tracking-wide" style={{ color: "#9db3b0" }}>
        {label}
      </span>
      <div className="relative overflow-hidden rounded-[6px]" style={{ background: "#f4efe4", padding: 8 }}>
        <img src={url} alt="" draggable={false} className="block w-full select-none" style={{ filter, opacity }} />
        {blotch ? <span aria-hidden className="absolute inset-0" style={{ opacity: blotch, background: "radial-gradient(circle at 25% 30%, rgba(60,30,20,.55), transparent 28%), radial-gradient(circle at 70% 65%, rgba(250,245,235,.7), transparent 30%), radial-gradient(circle at 80% 20%, rgba(60,30,20,.45), transparent 22%)" }} /> : null}
        {wet ? <span aria-hidden className="dev-liquid absolute inset-0" style={{ animationDuration: `${Math.abs(tilt) > 1 ? 1.2 : 4}s` }} /> : null}
      </div>
      {children}
    </div>
  );
}

/** The print coming up in the tray: pull it when it looks right (too soon: pale; too late: dark). */
function Tray({ url, ms, target, band, onDone, label, tray = "Developer", rock = false }: { url: string; ms: number; target: number; band?: boolean; onDone: (score: number) => void; label: string; tray?: string; rock?: boolean }) {
  const [p, setP] = useState(0);
  const [tilt, setTilt] = useState(0);
  const [still, setStill] = useState(0);
  const start = useRef(performance.now());
  const lastRock = useRef(performance.now());
  const stillSum = useRef(0);
  const done = useRef(false);
  const drag = useRef<number | null>(null);
  const report = useRef(onDone);
  report.current = onDone;
  useEffect(() => {
    let raf = 0;
    let prev = performance.now();
    const tick = () => {
      const now = performance.now();
      const t = Math.min(1, (now - start.current) / ms);
      setP(t);
      if (rock) {
        // Left still too long, the developer works unevenly: blotches.
        const idle = (now - lastRock.current) / 1000;
        if (idle > 1.6) stillSum.current += (now - prev) / 1000;
        setStill(clamp(stillSum.current / 4));
      }
      prev = now;
      if (t >= 1 && !done.current) {
        done.current = true;
        report.current(0);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ms, rock]);
  const rockIt = (dir: number) => {
    lastRock.current = performance.now();
    setTilt(dir * 4);
    window.setTimeout(() => setTilt(0), 350);
    sfx.slosh();
  };
  const pull = () => {
    if (done.current) return;
    done.current = true;
    sfx.tap();
    const timing = clamp(1 - Math.abs(p - target) / 0.22);
    onDone(rock ? timing * (1 - still * 0.35) : timing);
  };
  return (
    <div className="grid gap-3">
      <div
        className="touch-none"
        onPointerDown={(e) => rock && (drag.current = e.clientX)}
        onPointerMove={(e) => {
          if (!rock || drag.current == null) return;
          const dx = e.clientX - drag.current;
          if (Math.abs(dx) > 28) {
            rockIt(Math.sign(dx));
            drag.current = e.clientX;
          }
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <TrayView url={url} label={tray} filter={devFilter(p)} opacity={0.15 + Math.min(1, p * 1.4) * 0.85} tilt={tilt} blotch={rock ? still * 0.8 : 0} />
      </div>
      <div className="relative h-3 overflow-hidden rounded-full" style={{ background: "#3a1c18" }} aria-hidden>
        {band ? <span className="absolute inset-y-0" style={{ left: `${(target - 0.12) * 100}%`, width: "24%", background: "#7a3a2a" }} /> : null}
        <span className="absolute inset-y-0 left-0" style={{ width: `${p * 100}%`, background: SOFT }} />
      </div>
      {rock ? (
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button type="button" onClick={() => rockIt(tilt > 0 ? -1 : 1)} className={btn} style={ghost}>
            Rock the tray
          </button>
          <button type="button" onClick={pull} className={btn} style={solid}>
            {label}
          </button>
        </div>
      ) : (
        <button type="button" onClick={pull} className={btn} style={solid}>
          {label}
        </button>
      )}
    </div>
  );
}

/**
 * Focus the enlarger: turn the knob (drag it, or the arrow keys) until the grain in the focuser's
 * loupe is sharp. The easel shows the negative, light for dark.
 */
function Focus({ url, onDone }: { url: string; onDone: (score: number) => void }) {
  const [target] = useState(() => 25 + Math.random() * 50);
  const [v, setV] = useState(() => (Math.random() < 0.5 ? 6 : 94));
  const from = useRef<{ x: number; v: number } | null>(null);
  const off = Math.abs(v - target);
  const blur = off / 7;
  const set = (n: number) => {
    const next = clamp(n, 0, 100);
    if (Math.round(next / 4) !== Math.round(v / 4)) sfx.tap();
    setV(next);
  };
  return (
    <Bench say="Turn the knob till the grain is sharp">
      <div className="relative overflow-hidden rounded-md" style={{ background: "#121010", padding: "14px 14px 18px" }}>
        {/* The enlarger's light on the easel. */}
        <span aria-hidden className="absolute inset-x-6 top-0 h-full" style={{ background: "radial-gradient(ellipse at 50% 0%, rgba(255,248,230,.18), transparent 70%)" }} />
        <div className="relative mx-auto overflow-hidden" style={{ width: "88%", background: "#e9e4d8", padding: 6, boxShadow: "0 0 0 3px #b8b0a0" }}>
          <img src={url} alt="" draggable={false} className="block w-full" style={{ filter: `invert(1) grayscale(1) contrast(1.1) blur(${blur}px)` }} />
          {/* The grain focuser: a magnified circle of the middle. */}
          <span aria-hidden className="absolute left-1/2 top-1/2 size-[42%] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full" style={{ boxShadow: "0 0 0 4px #2b2b2b, 0 0 0 7px #6b6b6b, 0 6px 14px rgba(0,0,0,.6)" }}>
            <img src={url} alt="" draggable={false} className="absolute left-1/2 top-1/2 max-w-none" style={{ width: "460%", transform: "translate(-50%,-50%)", filter: `invert(1) grayscale(1) contrast(1.4) blur(${blur * 2.2}px)` }} />
            <span className="absolute inset-0" style={{ background: "repeating-radial-gradient(circle at 30% 40%, rgba(0,0,0,.18) 0 1px, transparent 1px 3px)", opacity: clamp(1 - off / 20), mixBlendMode: "multiply" }} />
          </span>
        </div>
      </div>
      <div className="flex items-center justify-center gap-4">
        <button type="button" aria-label="Turn left" onClick={() => set(v - 3)} className="size-11 rounded-full text-[20px]" style={ghost}>
          ‹
        </button>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Focus knob"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(v)}
          onKeyDown={(e) => (e.key === "ArrowLeft" || e.key === "ArrowDown" ? set(v - 2) : e.key === "ArrowRight" || e.key === "ArrowUp" ? set(v + 2) : null)}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            from.current = { x: e.clientX, v };
          }}
          onPointerMove={(e) => from.current && set(from.current.v + (e.clientX - from.current.x) / 2.2)}
          onPointerUp={() => (from.current = null)}
          onPointerCancel={() => (from.current = null)}
          className="relative size-[76px] touch-none rounded-full"
          style={{ background: "radial-gradient(circle at 35% 30%, #6b625a, #2b2624 70%)", boxShadow: "0 0 0 3px #1a1514, 0 4px 10px rgba(0,0,0,.6)", transform: `rotate(${v * 5.4}deg)` }}
        >
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} aria-hidden className="absolute left-1/2 top-0 h-full w-[3px] -translate-x-1/2" style={{ transform: `rotate(${i * 30}deg)` }}>
              <span className="block h-2 w-full rounded-full" style={{ background: "#14100f" }} />
            </span>
          ))}
          <span aria-hidden className="absolute left-1/2 top-1.5 h-4 w-1 -translate-x-1/2 rounded-full" style={{ background: "#e2b15a" }} />
        </div>
        <button type="button" aria-label="Turn right" onClick={() => set(v + 3)} className="size-11 rounded-full text-[20px]" style={ghost}>
          ›
        </button>
      </div>
      <button type="button" onClick={() => (sfx.tap(), onDone(clamp(1 - off / 30)))} className={btn} style={solid}>
        That’s sharp
      </button>
    </Bench>
  );
}

/** A test strip: five bands, two seconds to six. Pick the one that looks right. */
function TestStrip({ url, onPick }: { url: string; onPick: (secs: number, score: number) => void }) {
  const [right] = useState(() => 3 + Math.floor(Math.random() * 3)); // 3, 4 or 5 seconds
  const bands = [2, 3, 4, 5, 6];
  return (
    <Bench say="Read the test strip: which band looks right?">
      <div className="relative overflow-hidden rounded-md" style={{ background: "#f4efe4", padding: 8 }}>
        <div className="relative">
          <img src={url} alt="" draggable={false} className="block w-full opacity-0" />
          {bands.map((b, i) => {
            const d = b - right; // under (pale) or over (dark)
            return (
              <button
                key={b}
                type="button"
                aria-label={`${b} seconds`}
                onClick={() => (sfx.tap(), onPick(b, b === right ? 1 : Math.abs(d) === 1 ? 0.55 : 0.15))}
                className="absolute inset-y-0 overflow-hidden"
                style={{ left: `${i * 20}%`, width: "20%", boxShadow: "inset -1px 0 0 rgba(0,0,0,.25)" }}
              >
                <img src={url} alt="" draggable={false} className="absolute inset-y-0 max-w-none" style={{ left: `${-i * 100}%`, width: "500%", height: "100%", objectFit: "cover", filter: `brightness(${1 - d * 0.32}) contrast(${1 + Math.abs(d) * -0.15 + (d > 0 ? 0.3 : 0)}) sepia(.25)` }} />
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded px-1 text-[12px] font-bold" style={{ background: "rgba(42,20,18,.75)", color: INK }}>
                  {b}s
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-center text-[12.5px]" style={{ color: SOFT }}>
        Too pale is too short. Too dark is too long. Tap the band with true blacks and clean whites.
      </p>
    </Bench>
  );
}

/** Expose the paper: hold the enlarger lamp on for the seconds the test strip said. */
function Expose({ url, secs, onDone }: { url: string; secs: number; onDone: (score: number) => void }) {
  const [down, setDown] = useState<number | null>(null);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (down == null) return;
    let raf = 0;
    let last = -1;
    const tick = () => {
      const s = (performance.now() - down) / 1000;
      setT(s);
      if (Math.floor(s) !== last) {
        last = Math.floor(s);
        if (last > 0) sfx.timerTick(last === secs);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [down, secs]);
  const end = () => {
    if (down == null) return;
    const held = (performance.now() - down) / 1000;
    setDown(null);
    onDone(clamp(1 - Math.abs(held - secs) / 1.6));
  };
  const on = down != null;
  return (
    <Bench say={`Expose it for ${secs} seconds`}>
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-md" style={{ background: "#120c0b" }}>
        {/* The lamp's cone, and the blank paper on the easel catching it. */}
        <span aria-hidden className="absolute inset-0 transition-opacity duration-150" style={{ opacity: on ? 1 : 0, background: "conic-gradient(from 160deg at 50% -10%, transparent, rgba(255,250,235,.55) 20deg, transparent 40deg)" }} />
        <div className="relative w-[64%] overflow-hidden" style={{ background: on ? "#fffdf6" : "#d9d2c2", padding: 6, boxShadow: on ? "0 0 30px rgba(255,248,220,.6)" : "none" }}>
          <img src={url} alt="" draggable={false} className="block w-full" style={{ opacity: on ? 0.22 : 0, filter: "invert(1) grayscale(1)" }} />
        </div>
        {/* The darkroom timer: one sweep a second. */}
        <div className="absolute right-3 top-3 grid size-[62px] place-items-center rounded-full" style={{ background: "#1a1a1a", boxShadow: "0 0 0 3px #3a3a3a" }} aria-hidden>
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} className="absolute left-1/2 top-1/2 h-[46%] w-px origin-top" style={{ transform: `translateX(-50%) rotate(${i * 36 + 180}deg)` }}>
              <span className="absolute bottom-0 block h-1.5 w-px" style={{ background: i === secs ? "#ff6a4a" : "#888" }} />
            </span>
          ))}
          <span className="absolute left-1/2 top-1/2 h-[44%] w-[2px] origin-top rounded-full" style={{ background: "#ffd04a", transform: `translateX(-50%) rotate(${180 + t * 36}deg)` }} />
          <span className="relative mt-6 text-[11px] font-bold" style={{ color: "#ffd04a" }}>
            {on ? t.toFixed(1) : "0.0"}
          </span>
        </div>
      </div>
      <button
        type="button"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          sfx.lampOn();
          setDown(performance.now());
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && down == null && (sfx.lampOn(), setDown(performance.now()))}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && end()}
        className={btn + " touch-none"}
        style={on ? { background: "#ffd04a", color: "#2a1412" } : solid}
      >
        {on ? "Lamp on: let go at " + secs : "Hold to switch the lamp on"}
      </button>
    </Bench>
  );
}

/** Slide the exposed paper into the developer: drag it over the tray (or tap). */
function SlideIn({ onIn }: { onIn: () => void }) {
  const [y, setY] = useState(0);
  const from = useRef<number | null>(null);
  const go = () => (sfx.slosh(), onIn());
  return (
    <Bench say="Slide the paper into the developer">
      <div className="relative h-[230px] touch-none overflow-hidden rounded-md" style={{ background: "#1a0e0c" }}
        onPointerMove={(e) => {
          if (from.current == null) return;
          const dy = clamp(e.clientY - from.current, 0, 140);
          setY(dy);
          if (dy >= 120) {
            from.current = null;
            go();
          }
        }}
        onPointerUp={() => ((from.current = null), setY(0))}
        onPointerCancel={() => ((from.current = null), setY(0))}
      >
        <div className="absolute inset-x-6 bottom-3 h-[92px] rounded-[12px]" style={{ background: "linear-gradient(#1e2a2a, #0f1717)", boxShadow: "inset 0 0 0 3px #304040" }}>
          <span className="dev-liquid absolute inset-2 rounded-[6px]" />
          <span className="absolute bottom-1 left-3 text-[11px] font-semibold" style={{ color: "#9db3b0" }}>
            Developer
          </span>
        </div>
        <div
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            from.current = e.clientY - y;
          }}
          className="absolute left-1/2 top-4 h-[96px] w-[128px] -translate-x-1/2 rounded-[2px]"
          style={{ background: "#f8f4ea", boxShadow: "0 6px 14px rgba(0,0,0,.5)", transform: `translate(-50%, ${y}px) rotate(${y / 40}deg)`, cursor: "grab" }}
        >
          <span className="grid size-full place-items-center font-hand text-[16px]" style={{ color: "#8a7f70" }}>
            drag me down
          </span>
        </div>
      </div>
      <button type="button" onClick={go} className={btn} style={solid}>
        Slide it in
      </button>
    </Bench>
  );
}

/** Wash: swipe the print back and forth under the running tap until it's clean. */
function Wash({ url, onDone }: { url: string; onDone: () => void }) {
  const [clean, setClean] = useState(0);
  const [x, setX] = useState(0);
  const from = useRef<number | null>(null);
  const last = useRef(0);
  const finished = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (clean < 1 || finished.current) return;
    finished.current = true;
    window.setTimeout(() => done.current(), 450);
  }, [clean]);
  const add = (n: number) => {
    setClean((c) => clamp(c + n));
    const now = performance.now();
    if (now - last.current > 500) {
      last.current = now;
      sfx.rinse();
    }
  };
  return (
    <Bench say="Wash it under the tap: swipe it back and forth">
      <div
        className="relative h-[240px] touch-none overflow-hidden rounded-md"
        style={{ background: "linear-gradient(#1a0e0c, #24302f)" }}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          from.current = e.clientX;
        }}
        onPointerMove={(e) => {
          if (from.current == null) return;
          const dx = e.clientX - from.current;
          from.current = e.clientX;
          setX((v) => clamp(v + dx, -70, 70));
          add(Math.abs(dx) / 550);
        }}
        onPointerUp={() => (from.current = null)}
        onPointerCancel={() => (from.current = null)}
      >
        {/* The tap, and its stream. */}
        <span aria-hidden className="absolute left-1/2 top-0 h-5 w-10 -translate-x-1/2 rounded-b-md" style={{ background: "#8a8f94" }} />
        <span aria-hidden className="dev-stream absolute left-1/2 top-5 bottom-0 w-[10px] -translate-x-1/2" />
        <div className="absolute left-1/2 top-[70px] w-[58%]" style={{ transform: `translate(calc(-50% + ${x}px), 0) rotate(${x / 30}deg)` }}>
          <div className="relative overflow-hidden" style={{ background: "#f4efe4", padding: 6, boxShadow: "0 6px 14px rgba(0,0,0,.45)" }}>
            <img src={url} alt="" draggable={false} className="block w-full" />
            {/* Fixer still on it: a yellow film that the water clears. */}
            <span aria-hidden className="absolute inset-0" style={{ background: "rgba(214,190,90,.45)", opacity: 1 - clean }} />
            <span aria-hidden className="dev-liquid absolute inset-0" />
          </div>
        </div>
      </div>
      <div className="relative h-3 overflow-hidden rounded-full" style={{ background: "#3a1c18" }} aria-hidden>
        <span className="absolute inset-y-0 left-0 transition-[width]" style={{ width: `${clean * 100}%`, background: "#7fb0c9" }} />
      </div>
      <button type="button" onClick={() => add(0.34)} className={btn} style={ghost}>
        Rinse
      </button>
    </Bench>
  );
}

/** Hang it on the line to dry, with how it went. */
function Hang({ url, score, onDone }: { url: string; score: number; onDone: () => void }) {
  useEffect(() => {
    const t1 = window.setTimeout(() => sfx.clip(), 650);
    return () => window.clearTimeout(t1);
  }, []);
  const word = score > 0.9 ? "A darkroom-perfect print" : score > 0.7 ? "A good, clean print" : score > 0.45 ? "Not bad. A little muddy" : "Rough, but it’s a print";
  return (
    <Bench say="Hang it up to dry">
      <div className="relative overflow-hidden rounded-md pt-6" style={{ background: "#1a0e0c", height: 280 }}>
        <span aria-hidden className="absolute inset-x-0 top-5 h-[2px]" style={{ background: "#8a7a6a" }} />
        <div className="dev-hang absolute left-1/2 top-[14px] w-[62%]" style={{ transformOrigin: "50% 0" }}>
          <span aria-hidden className="absolute left-1/2 -top-1 z-10 h-6 w-3 -translate-x-1/2 rounded-sm" style={{ background: "#c9a26a", boxShadow: "inset -2px 0 0 #8a6a3a" }} />
          <div style={{ background: "#f4efe4", padding: 7, boxShadow: "0 10px 20px rgba(0,0,0,.5)" }}>
            <img src={url} alt="" draggable={false} className="block w-full" />
          </div>
        </div>
      </div>
      <p className="text-center font-serif text-[18px]" style={{ color: INK }}>
        {word}
      </p>
      <div className="flex justify-center gap-1" aria-label={`${Math.round(score * 5)} of 5 stars`}>
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} aria-hidden className="text-[22px]" style={{ color: i < Math.round(score * 5) ? "#e2b15a" : "#5a3a34" }}>
            ★
          </span>
        ))}
      </div>
      <button type="button" onClick={onDone} className={btn} style={solid}>
        Take it down
      </button>
    </Bench>
  );
}

const STEPS = ["Focus", "Test", "Expose", "Develop", "Fix", "Wash", "Dry"] as const;

/** Pick how to develop it, then do it. Reports how well it went (0 to 1). */
export function DevelopBench({ url, blurry, onDeveloped }: { url: string; blurry: boolean; onDeveloped: (mode: DevelopMode, score: number) => void }) {
  const [mode, setMode] = useState<DevelopMode | null>(null);
  const [step, setStep] = useState(0);
  const [secs, setSecs] = useState(4);
  const [inTray, setInTray] = useState(false);
  const scores = useRef<number[]>([]);
  const avg = () => scores.current.reduce((a, b) => a + b, 0) / Math.max(1, scores.current.length);
  const next = (s?: number) => {
    if (s != null) scores.current.push(s);
    setStep((n) => n + 1);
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
            ["full", "The full process", `By hand: focus, test strip, expose, develop, fix, wash, dry. A little better still${blurry ? ", and done nearly perfectly it can save this blurry one, just" : ""}.`],
          ] as const
        ).map(([m, name, note]) => (
          <button key={m} type="button" onClick={() => (m === "quick" ? onDeveloped("quick", 0) : setMode(m))} className="rounded-xl px-3.5 py-2.5 text-left" style={{ background: "#3a1c18", color: INK }}>
            <span className="block text-[15px] font-semibold">{name}</span>
            <span className="block text-[12.5px]" style={{ color: SOFT }}>
              {note}
            </span>
          </button>
        ))}
      </div>
    );
  if (mode === "timing") return <Tray url={url} ms={6000} target={0.62} label="Pull it out" onDone={(s) => onDeveloped("timing", s)} />;
  return (
    <div className="grid gap-3">
      {/* Where you are: seven steps, as little dots with names. */}
      <ol aria-label="The full process" className="flex items-start justify-between gap-0.5">
        {STEPS.map((s, i) => (
          <li key={s} className="flex min-w-0 flex-1 flex-col items-center gap-1" aria-current={i === step ? "step" : undefined}>
            <span className="grid size-6 place-items-center rounded-full text-[11px] font-bold" style={{ background: i < step ? "#7a3a2a" : i === step ? INK : "#3a1c18", color: i === step ? "#2a1412" : INK }}>
              {i < step ? "✓" : i + 1}
            </span>
            <span className="truncate text-[11px]" style={{ color: i === step ? INK : SOFT }}>
              {s}
            </span>
          </li>
        ))}
      </ol>
      {step === 0 ? <Focus key="f" url={url} onDone={next} /> : null}
      {step === 1 ? <TestStrip key="t" url={url} onPick={(s, score) => (setSecs(s), next(score))} /> : null}
      {step === 2 ? <Expose key="e" url={url} secs={secs} onDone={next} /> : null}
      {step === 3 ? (
        inTray ? (
          <Bench say="Rock the tray. Pull it when it looks right">
            <Tray key="d" url={url} ms={7000} target={0.62} rock label="Into the stop bath" onDone={(s) => (setInTray(false), next(s))} />
          </Bench>
        ) : (
          <SlideIn key="s" onIn={() => setInTray(true)} />
        )
      ) : null}
      {step === 4 ? (
        <Bench say="In the fixer: out when the bar's in the dark band">
          <Tray key="x" url={url} ms={2800} target={0.5} band tray="Fixer" label="Out of the fixer" onDone={next} />
        </Bench>
      ) : null}
      {step === 5 ? <Wash key="w" url={url} onDone={() => next()} /> : null}
      {step === 6 ? <Hang key="h" url={url} score={avg()} onDone={() => onDeveloped("full", avg())} /> : null}
    </div>
  );
}
