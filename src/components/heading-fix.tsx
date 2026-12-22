/**
 * Fixing the hunt's direction beam when the phone's compass is off. First a figure 8 (the phone
 * resets its own compass when it's waved about), then a short straight walk: the way GPS says you
 * went, against the way the compass said you were facing, is how far off it is. That's kept on this
 * phone (heading.ts) and added to every reading.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { headingOffset, rawHeadingNow, setHeadingOffset } from "@/lib/heading";
import { latestLiveFix, onLiveFix } from "@/lib/live-dot";
import { useBackClose } from "@/lib/sheet-back";

/** How far to walk before the GPS way counts (meters), and how sure each end of it must be. */
export const WALK_M = 20;
const FIX_SURE_M = 15;
/** Steadier than this (0 to 1: how much the compass readings agree on the walk), or it starts over. */
const STEADY = 0.8;

const R = Math.PI / 180;
function metersBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const dy = (b.lat - a.lat) * 111_320;
  const dx = (b.lon - a.lon) * 111_320 * Math.cos(a.lat * R);
  return Math.hypot(dx, dy);
}
function bearingBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const dy = b.lat - a.lat;
  const dx = (b.lon - a.lon) * Math.cos(a.lat * R);
  return ((Math.atan2(dx, dy) / R) % 360 + 360) % 360;
}
/** Smallest turn from a to b, -180 to 180. */
const turn = (a: number, b: number) => ((b - a + 540) % 360) - 180;

type Step = "wave" | "walk" | "done";
type Result = { off: number; reset?: boolean } | { failed: string };

export function HeadingFix({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const [step, setStep] = useState<Step>("wave");
  const [walked, setWalked] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [noCompass, setNoCompass] = useState(false);
  const [wobbly, setWobbly] = useState(false);
  const before = useRef(headingOffset());

  // No compass readings at all after a moment: this phone can't be fixed here.
  useEffect(() => {
    const t = window.setTimeout(() => setNoCompass(rawHeadingNow() == null), 2500);
    return () => window.clearTimeout(t);
  }, []);

  // The walk: compass readings (as unit vectors, so 359° and 1° average to 0°) and where you set off.
  useEffect(() => {
    if (step !== "walk") return;
    let start: { lat: number; lon: number } | null = null;
    let sx = 0;
    let sy = 0;
    let n = 0;
    const startOver = () => {
      start = null;
      sx = sy = n = 0;
      setWalked(0);
    };
    const sample = window.setInterval(() => {
      const h = rawHeadingNow();
      if (h == null || !start) return;
      sx += Math.sin(h * R);
      sy += Math.cos(h * R);
      n++;
      // Spun round or waved about on the way: start again from here.
      if (n >= 10 && Math.hypot(sx, sy) / n < STEADY) {
        setWobbly(true);
        startOver();
      }
    }, 150);
    const take = (fix: { lat: number; lon: number; accuracy?: number | null }) => {
      if (fix.accuracy != null && fix.accuracy > FIX_SURE_M) return;
      if (!start) {
        start = { lat: fix.lat, lon: fix.lon };
        return;
      }
      const m = metersBetween(start, fix);
      setWalked(Math.min(WALK_M, m));
      if (m < WALK_M || n < 5) return;
      const went = bearingBetween(start, fix);
      const faced = ((Math.atan2(sx, sy) / R) % 360 + 360) % 360;
      // The new fix: what turns the raw compass onto the way you walked.
      const off = Math.round(turn(faced, went));
      setHeadingOffset(off);
      setResult({ off: Math.round(turn(before.current, ((off % 360) + 360) % 360)) });
      setStep("done");
    };
    const now = latestLiveFix();
    if (now) take(now);
    const stop = onLiveFix(take);
    return () => {
      stop();
      window.clearInterval(sample);
    };
  }, [step]);

  const pct = Math.round((walked / WALK_M) * 100);
  const offNow = headingOffset();
  const sheet = (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40" onClick={onClose} data-testid="heading-fix">
      <div
        role="dialog"
        aria-label="Fix the direction"
        className="w-full max-w-md rounded-t-2xl border border-line bg-surface px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted/40" />
        <h2 className="text-[19px] font-bold">Fix the direction</h2>
        {noCompass ? (
          <p className="mt-2 text-[15px] text-muted">This phone isn't sharing its compass right now, so there's nothing to fix. Try again with the app open on the map.</p>
        ) : step === "wave" ? (
          <>
            <p className="mt-2 text-[15px]">Wave your phone in a figure 8 a few times, slowly, turning it as you go. That resets the phone's own compass.</p>
            <svg viewBox="0 0 120 60" className="mx-auto my-3 h-16 w-32" aria-hidden>
              <path id="fig8" d="M60 30 C 40 5, 10 5, 10 30 S 40 55, 60 30 S 110 5, 110 30 S 80 55, 60 30" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
              <circle r="6" className="fill-accent">
                <animateMotion dur="2.4s" repeatCount="indefinite">
                  <mpath href="#fig8" />
                </animateMotion>
              </circle>
            </svg>
            <button type="button" className="w-full rounded-xl bg-accent py-3 text-[16px] font-bold text-white" onClick={() => setStep("walk")}>
              Done waving
            </button>
          </>
        ) : step === "walk" ? (
          <>
            <p className="mt-2 text-[15px]">Hold your phone flat in front of you, top pointing ahead, and walk straight for about 30 steps.</p>
            {wobbly ? <p className="mt-1 text-[14px] text-muted">Keep it pointing the way you walk: starting the count again from here.</p> : null}
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-muted/20" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="How far you've walked">
              <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1.5 text-[13px] text-muted">{walked ? `${Math.round(walked * 3.28)} of ${Math.round(WALK_M * 3.28)} ft` : "Waiting for a good GPS fix…"}</p>
            <button type="button" className="mt-3 w-full rounded-xl border border-line py-3 text-[15px] font-semibold" onClick={onClose}>
              Just the figure 8 for now
            </button>
          </>
        ) : result && "off" in result ? (
          <>
            <p className="mt-2 text-[15px]" data-testid="heading-fix-result">
              {Math.abs(result.off) < 8
                ? `Your compass was close already (${Math.abs(result.off)}° off). All set.`
                : `Fixed: your compass was ${Math.abs(result.off)}° off to the ${result.off > 0 ? "left" : "right"}. The beam points the right way now.`}
            </p>
            <button type="button" className="mt-3 w-full rounded-xl bg-accent py-3 text-[16px] font-bold text-white" onClick={onClose}>
              Done
            </button>
          </>
        ) : null}
        {offNow && step !== "walk" ? (
          <button
            type="button"
            className="mt-3 w-full text-center text-[13.5px] text-muted underline"
            onClick={() => {
              setHeadingOffset(0);
              onClose();
            }}
          >
            Undo the fix ({offNow > 180 ? 360 - offNow : offNow}°)
          </button>
        ) : null}
      </div>
    </div>
  );
  return typeof document === "undefined" ? null : createPortal(sheet, document.body);
}
