// The first-day walkthrough (claude/new-players-and-wagers.md): Luann gets a new player out the door
// and through one full loop. In the diner she gives the town in three lines and a tip about a spot
// that's out now (held for you); back in town after your first catch, Hal's binoculars, a word on
// selling the photo, and a first hand at the card table; then what's out next. Skippable at any
// point; the field manual can start it again (restartWalkthrough).
import { useEffect, useState } from "react";
import { Talk } from "@/components/talk";
import { portraitOf, voiceOf } from "@/lib/hollow-creek";
import type { Forecast } from "@/components/hollow-creek";
import * as sfx from "@/lib/sfx";

const KEY = "hunt-walkthrough";
export type WalkStep = "start" | "out" | "caught" | "next" | "done";

export function walkStep(): WalkStep {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "out" || v === "caught" || v === "next" || v === "done") return v;
  } catch {
    // Storage off: it just won't remember.
  }
  return "start";
}
function setStep(s: WalkStep) {
  try {
    localStorage.setItem(KEY, s);
  } catch {
    // Storage off: it just won't remember.
  }
}
/** From the field manual: walk me through it again. */
export function restartWalkthrough() {
  try {
    localStorage.removeItem(KEY);
    localStorage.setItem("hunt-walkthrough-again", "1");
  } catch {
    // Storage off: it just won't remember.
  }
}
/** Started again from the field manual: your catch count then (it moves on at the next one), or null. */
function againBase(catches: number): number | null {
  try {
    const v = localStorage.getItem("hunt-walkthrough-again");
    if (v === null) return null;
    if (v === "1") {
      localStorage.setItem("hunt-walkthrough-again", `n${catches}`);
      return catches;
    }
    return Number(v.slice(1)) || 0;
  } catch {
    return null;
  }
}

let giftAsked: Promise<boolean> | null = null;
const LUANN = "Luann";
const HAL = "Hal Brandt";
const t = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const miles = (m: number) => (m < 0.1 ? "right here" : `${m.toFixed(1)} miles off`);
const late = () => {
  const h = new Date().getHours();
  return h >= 21 || h < 6;
};

type Line = { who: string; text: string };
type Button = { label: string; go: () => void; main?: boolean };

/**
 * Where the walkthrough is: which step shows (or none), and which room the town should open in.
 * `catches` is null until the Hunt knows (then nothing shows).
 */
export function useWalkthrough(catches: number | null, on: boolean) {
  const [step, setLocal] = useState<WalkStep>(() => walkStep());
  useEffect(() => {
    if (!on || catches === null) return;
    const base = againBase(catches);
    if (base === null) {
      // Old hands never see it; a first catch moves it on.
      if (step === "start" && catches > 0) return void (setStep("done"), setLocal("done"));
      if (step === "out" && catches > 0) return void (setStep("caught"), setLocal("caught"));
    } else if (step === "out" && catches > base) return void (setStep("caught"), setLocal("caught"));
  }, [catches, on, step]);
  const go = (s: WalkStep) => {
    setStep(s);
    setLocal(s);
    if (s === "done") {
      try {
        localStorage.removeItem("hunt-walkthrough-again");
      } catch {
    // Storage off: it just won't remember.
  }
    }
  };
  const showing = on && catches !== null && step !== "done";
  return { step: showing ? step : ("done" as WalkStep), go };
}

export function Walkthrough({
  step,
  go,
  forecast,
  canHold,
  onHold,
  onHeadOut,
  onCards,
  onForecast,
  onGift,
  inline = false,
}: {
  /** In a room's speaker panel, not floating over the town. */
  inline?: boolean;
  step: WalkStep;
  go: (s: WalkStep) => void;
  forecast: Forecast[];
  canHold: boolean;
  onHold?: (f: Forecast) => Promise<string | null>;
  onHeadOut: () => void;
  onCards: () => void;
  onForecast: () => void;
  onGift: () => Promise<boolean>;
}) {
  const [i, setI] = useState(0);
  const [gift, setGift] = useState<boolean | null>(null);
  useEffect(() => setI(0), [step]);
  const now = forecast.filter((f) => f.sure && f.from <= Date.now());
  const held = now.find((f) => f.held);
  // Her tip: what's held for you, else the nearest thing out now that needs no gear, else the nearest.
  const tip = held ?? now.find((f) => !f.gear.length) ?? now[0] ?? null;
  const later = forecast.find((f) => f.from > Date.now() && !f.held);
  const heldUntil = tip?.held ? Math.max(...forecast.filter((f) => f.held && f.spot === tip.spot).map((f) => f.until)) : 0;

  useEffect(() => {
    if (step !== "caught" || gift !== null) return;
    let dead = false;
    // Asked once per page: the server gives it once ever, so a second ask (StrictMode) would say no.
    giftAsked ??= onGift();
    giftAsked
      .then((g) => !dead && setGift(g))
      .catch(() => !dead && setGift(false));
    return () => {
      dead = true;
    };
  }, [step, gift, onGift]);

  const skip: Button = { label: "Skip", go: () => (sfx.tap(), go("done")) };
  const headOut = async () => {
    if (tip && !tip.held && canHold && onHold) await onHold(tip);
    sfx.swoosh();
    go("out");
    onHeadOut();
  };

  let lines: Line[] = [];
  let buttons: Button[] = [];
  if (step === "start") {
    lines = [
      { who: LUANN, text: "New in town? Sit down, hon. Coffee’s on me." },
      { who: LUANN, text: "Three things. The Bureau pays for photos. Hal sells the gear. And the card table’s always open." },
    ];
    if (tip)
      lines.push({
        who: LUANN,
        text: `Somebody saw something by ${tip.name}, ${miles(tip.miles)}. A ${tip.creature}, they said.${canHold || tip.held ? ` I’ll tell it to stick around till ${t(tip.held ? heldUntil : tip.until + 2 * 3600_000)}.` : ""}${tip.gear.length ? ` You’ll want ${tip.gear.join(" and ").toLowerCase()} for that one.` : ""} Get within a hundred feet and your camera does the rest.`,
      });
    else if (late()) lines.push({ who: LUANN, text: "Come back in the morning. Nothing good’s out there for a beginner at this hour." });
    else lines.push({ who: LUANN, text: `Quiet right now.${later ? ` Something’s due at ${later.name} around ${t(later.from)}.` : ""} Check the forecast; things turn up every couple of hours.` });
    buttons = tip ? [{ label: "I’ll go look", go: () => void headOut(), main: true }, skip] : [{ label: "The forecast", go: onForecast, main: true }, skip];
  } else if (step === "out") {
    lines = [{ who: LUANN, text: tip ? `Still looking? ${tip.held ? "It’s" : "Something’s"} out at ${tip.name}, ${miles(tip.miles)}${tip.held ? `, till ${t(heldUntil)}` : ""}.` : "Nothing near you right now. Check the forecast and try again in a bit." }];
    buttons = tip ? [{ label: "Head out", go: () => void headOut(), main: true }, skip] : [{ label: "The forecast", go: onForecast, main: true }, skip];
  } else if (step === "caught") {
    lines = [
      { who: LUANN, text: "Well, look at you. Your first one! Walt’s going to want that for the front page." },
      ...(gift ? [{ who: HAL, text: "Here. A pair of binoculars, on the house. Some of them you can only see from across the fence." }] : []),
      { who: LUANN, text: "Open the photo from your catch to sell it. The Bureau, the Courier and the bounty hunters all bid; pick the best." },
      { who: LUANN, text: "Now sit. Nancy’ll deal you a hand of Sightings. The regulars play for stakes, once you’ve been out a few times." },
    ];
    buttons = [{ label: "Deal me in", go: () => (go("next"), onCards()), main: true }, { label: "Later", go: () => go("next") }];
  } else if (step === "next") {
    lines = [
      {
        who: LUANN,
        text: `${later ? `Tonight, a ${later.creature} is due at ${later.name} around ${t(later.from)}.` : "Something new turns up every couple of hours."} The forecast in town has the rest. That’s all you need, hon. The field manual has the fine print.`,
      },
    ];
    buttons = [{ label: "Thanks, Luann", go: () => go("done"), main: true }];
  } else return null;

  const line = lines[Math.min(i, lines.length - 1)]!;
  const last = i >= lines.length - 1;
  return (
    <section
      aria-label="Luann’s walkthrough"
      className={inline ? "grid gap-3" : "absolute inset-x-0 bottom-0 z-20 grid gap-3 rounded-t-[22px] border-t-2 bg-[#fbf7ee] px-3.5 pt-3.5 pb-4 shadow-[0_-6px_18px_rgba(42,38,32,.25)]"}
      style={inline ? undefined : { borderColor: "#2a2620" }}
    >
      <Talk
        key={`${step}-${i}`}
        who={line.who}
        text={line.text}
        face={portraitOf(line.who) ? { src: portraitOf(line.who)!, zoom: true } : null}
        mark={line.who[0]}
        tint={line.who === HAL ? "#7d6c4a" : "#8a3b2e"}
        pitch={voiceOf(line.who).pitch}
        voiceId={voiceOf(line.who).id}
        quiet={!voiceOf(line.who).id}
      />
      <div className="flex items-center gap-2">
        <span className="mr-auto text-[12px] text-[#6b6355]" aria-label={`Step ${i + 1} of ${lines.length}`}>
          {lines.length > 1 ? lines.map((_, n) => <span key={n} aria-hidden className={"mr-1 inline-block size-1.5 rounded-full " + (n <= i ? "bg-[#2a2620]" : "bg-[#cfc6b2]")} />) : null}
        </span>
        {last ? (
          buttons.map((b) => (
            <button key={b.label} type="button" onClick={b.go} className={"h-11 rounded-full px-4 text-[14px] font-semibold " + (b.main ? "bg-[#e23d2b] text-[#1a0d0a]" : "border border-[#2a2620] text-[#2a2620]")}>
              {b.label}
            </button>
          ))
        ) : (
          <>
            <button type="button" onClick={skip.go} className="h-11 rounded-full border border-[#2a2620] px-4 text-[14px] font-semibold text-[#2a2620]">
              Skip
            </button>
            <button type="button" onClick={() => setI(i + 1)} className="h-11 rounded-full bg-[#2a2620] px-5 text-[14px] font-semibold text-[#fbf7ee]">
              Next
            </button>
          </>
        )}
      </div>
    </section>
  );
}
