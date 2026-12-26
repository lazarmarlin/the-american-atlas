/**
 * The chat's telegraph: a brass key in place of the keyboard. Tap it for a dot, hold it for a dash,
 * pause to end a letter. Spaces between words you add yourself, with Space. The paper tape above shows each letter's code
 * and what it reads as. Don't know Morse? Open the code chart: it stays up above the key, narrows to
 * the letters your dots and dashes could still become, and tapping a letter plays it and shows it as a
 * guide to key in (it doesn't key it for you). Or type instead and it's sent as Morse anyway.
 *
 * What arrives is a telegram card (ChatTelegramCard): the dots and dashes, a play button that clicks
 * it out at the sender's speed with the letters appearing as they finish, and Decode for the impatient.
 * The message itself is an ordinary text of dots and dashes (morse.ts).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Delete, Grid3x3, Keyboard, Play, Send, Square, X } from "lucide-react";
import { MAX_MORSE, MORSE, SPEEDS, decodeWords, letterOf, readTelegram, schedule, startsOf, telegramBody, unitMs } from "@/lib/morse";
import { keyDown, playMorse } from "@/lib/sfx";
import { haptic } from "@/lib/haptic";

type Mark = { code: string; ch: string };
const SPACE: Mark = { code: "/", ch: " " };
const SPEED_KEY = "telegraph-speed";
/** Dots and dashes as they're printed: a raised dot and a proper dash. */
/** A letter's code, drawn: round dots and proper dashes, centered on the line whatever the font. */
function Code({ code, small = false }: { code: string; small?: boolean }) {
  return (
    <span className={"tg-code" + (small ? " tg-code-sm" : "")} aria-label={code.replace(/\./g, "dot ").replace(/-/g, "dash ").trim()}>
      {[...code].map((m, i) => (
        <i key={i} className={m === "." ? "tg-dot" : "tg-dash"} />
      ))}
    </span>
  );
}
/** The chart: letters first, then numbers. */
const CHART = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].map((ch) => [ch, MORSE[ch]!] as const);

function morseOf(marks: Mark[]) {
  const words: string[][] = [[]];
  for (const m of marks) {
    if (m.code === "/") words.push([]);
    else words[words.length - 1]!.push(m.code);
  }
  return words
    .filter((w) => w.length)
    .map((w) => w.join(" "))
    .join(" / ");
}
function marksOf(text: string): Mark[] {
  const out: Mark[] = [];
  for (const c of text.toUpperCase()) {
    if (/\s/.test(c)) {
      if (out.length && out[out.length - 1]!.code !== "/") out.push(SPACE);
    } else if (MORSE[c]) out.push({ code: MORSE[c]!, ch: c });
  }
  return out;
}

function savedSpeed() {
  try {
    const id = localStorage.getItem(SPEED_KEY);
    return SPEEDS.find((s) => s.id === id) ?? SPEEDS[0];
  } catch {
    return SPEEDS[0];
  }
}

/** The letter you picked in the chart, mark by mark: green as you get each one, red if one's wrong. */
function Guide({ target, keyed }: { target: string; keyed: string }) {
  const code = MORSE[target] ?? "";
  const wrong = keyed.length > code.length || [...keyed].some((m, i) => m !== code[i]);
  return (
    <div className={"tg-guide" + (wrong ? " tg-guide-wrong" : "")} aria-live="polite">
      <span className="tg-guide-ch">{target}</span>
      <span className="flex items-center gap-1.5">
        {[...code].map((m, i) => {
          const state = i < keyed.length ? (keyed[i] === m ? "ok" : "bad") : i === keyed.length ? "next" : "todo";
          return <i key={i} className={(m === "." ? "tg-gdot" : "tg-gdash") + " tg-g-" + state} />;
        })}
      </span>
      <span className="tg-guide-say">{wrong ? "Not quite. Pause and try again." : keyed.length >= code.length ? "That's it." : code[keyed.length] === "." ? "Now a dot: tap" : "Now a dash: hold"}</span>
    </div>
  );
}

/** The brass key itself, drawn. `down` presses the lever onto its contact. */
function KeyArt({ down }: { down: boolean }) {
  return (
    <svg viewBox="0 0 320 112" className="tg-key-art" aria-hidden>
      <defs>
        <linearGradient id="tg-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a4a28" />
          <stop offset="1" stopColor="#3e2314" />
        </linearGradient>
        <linearGradient id="tg-brass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4dc8a" />
          <stop offset="0.45" stopColor="#c99a3a" />
          <stop offset="1" stopColor="#7a5a1a" />
        </linearGradient>
        <linearGradient id="tg-knob" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a4038" />
          <stop offset="1" stopColor="#12100e" />
        </linearGradient>
        <radialGradient id="tg-spark">
          <stop offset="0" stopColor="#fff6c8" />
          <stop offset="0.4" stopColor="#ffc24a" stopOpacity="0.8" />
          <stop offset="1" stopColor="#ff9a2a" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* The walnut base, with a little grain. */}
      <rect x={8} y={74} width={304} height={34} rx={10} fill="url(#tg-wood)" />
      <path d="M20 84 C80 80 140 90 200 84 S290 82 300 86 M24 96 C90 92 150 100 220 95 S280 96 298 98" stroke="#2a160c" strokeWidth={1} fill="none" opacity={0.5} />
      <rect x={8} y={74} width={304} height={4} rx={2} fill="#9a6a40" opacity={0.6} />
      {/* Binding posts and their wires, out the back. */}
      <path d="M28 80 C14 70 6 60 0 58 M44 80 C36 66 24 54 12 50" stroke="#5a3a2a" strokeWidth={2} fill="none" />
      <circle cx={28} cy={80} r={5} fill="url(#tg-brass)" />
      <circle cx={44} cy={80} r={5} fill="url(#tg-brass)" />
      {/* The trunnion (the pivot) and the contact. */}
      <rect x={70} y={52} width={14} height={24} rx={2} fill="url(#tg-brass)" />
      <rect x={214} y={68} width={10} height={8} rx={1.5} fill="#c8ccd4" />
      {down ? <circle cx={219} cy={66} r={14} fill="url(#tg-spark)" /> : null}
      {/* The spring under the lever. */}
      <path
        d={down ? "M176 76 l6 -2 l-12 -2 l12 -2 l-12 -2 l12 -2 l-6 -1" : "M176 76 l6 -3 l-12 -3 l12 -3 l-12 -3 l12 -3 l-6 -2"}
        stroke="#b8bcc6"
        strokeWidth={2}
        fill="none"
      />
      {/* The lever and the knob: they swing down together about the pivot. */}
      <g style={{ transform: down ? "rotate(3.2deg)" : "rotate(0deg)", transformOrigin: "77px 58px", transition: "transform 40ms" }}>
        <rect x={52} y={54} width={196} height={9} rx={4.5} fill="url(#tg-brass)" />
        <rect x={52} y={54} width={196} height={2.5} rx={1.2} fill="#fff4c0" opacity={0.6} />
        <circle cx={77} cy={58} r={5} fill="#7a5a1a" />
        <rect x={214} y={62} width={10} height={4} fill="#c8ccd4" />
        <rect x={244} y={36} width={34} height={22} rx={4} fill="url(#tg-knob)" />
        <ellipse cx={261} cy={36} rx={28} ry={10} fill="#2a2420" />
        <ellipse cx={261} cy={34} rx={28} ry={10} fill="url(#tg-knob)" />
        <ellipse cx={254} cy={31} rx={12} ry={3.5} fill="#fff" opacity={0.18} />
      </g>
    </svg>
  );
}

export function TelegraphKey({ onSend, onClose }: { onSend: (body: string) => void; onClose: () => void }) {
  const [speed, setSpeed] = useState(savedSpeed);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [current, setCurrent] = useState("");
  const [down, setDown] = useState(false);
  const [mode, setMode] = useState<"key" | "type">("key");
  const [chart, setChart] = useState(false);
  /** The letter picked in the chart to key in next: shown as a guide, ticked off mark by mark. */
  const [target, setTarget] = useState<string | null>(null);
  /** The chart's row of numbers, which you can put away (kept on this phone). */
  const [numbers, setNumbers] = useState(() => {
    try {
      return localStorage.getItem("telegraph-numbers") !== "off";
    } catch {
      return true;
    }
  });
  const toggleNumbers = () =>
    setNumbers((on) => {
      try {
        localStorage.setItem("telegraph-numbers", on ? "off" : "on");
      } catch {
        /* fine */
      }
      return !on;
    });
  const [typed, setTyped] = useState("");
  const tape = useRef<HTMLDivElement>(null);
  const pressAt = useRef(0);
  const release = useRef<(() => void) | null>(null);
  const timers = useRef<number[]>([]);
  const curRef = useRef("");
  curRef.current = current;
  const u = unitMs(speed.wpm);
  const morse = morseOf(marks);
  const full = morse.length >= MAX_MORSE - 8;

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => clearTimers, []);
  useEffect(() => {
    tape.current?.scrollTo({ left: tape.current.scrollWidth, behavior: "smooth" });
  }, [marks.length, current]);

  /** The letter being keyed is done: onto the tape. */
  const commit = useCallback(() => {
    const code = curRef.current;
    if (!code) return;
    setMarks((m) => [...m, { code, ch: letterOf(code) }]);
    setCurrent("");
    setTarget(null);
  }, []);
  const space = useCallback(() => {
    setMarks((m) => (m.length && m[m.length - 1]!.code !== "/" ? [...m, SPACE] : m));
  }, []);

  // A ref too, so a tap quicker than a redraw still lets go.
  const isDown = useRef(false);
  const press = () => {
    if (isDown.current || full) return;
    isDown.current = true;
    clearTimers();
    pressAt.current = performance.now();
    release.current = keyDown();
    haptic("tick");
    setDown(true);
  };
  const lift = () => {
    if (!isDown.current) return;
    isDown.current = false;
    setDown(false);
    release.current?.();
    release.current = null;
    const held = performance.now() - pressAt.current;
    // Held for more than two dots' worth: a dash. (A little generous at the slow speed.)
    const mark = held > u * (speed.id === "slow" ? 2.2 : 2) ? "-" : ".";
    setCurrent((c) => (c.length >= 7 ? c : c + mark));
    // Pause long enough and the letter's done. Spaces between words are yours to add (the Space button).
    timers.current.push(window.setTimeout(commit, u * 3 * 1.5));
  };

  // On a computer, the space bar is the key.
  useEffect(() => {
    if (mode !== "key") return;
    const dn = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea")) return;
      e.preventDefault();
      press();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      lift();
    };
    window.addEventListener("keydown", dn);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", dn);
      window.removeEventListener("keyup", up);
    };
  });

  const back = () => {
    clearTimers();
    if (current) return setCurrent("");
    setMarks((m) => m.slice(0, -1));
  };
  const send = () => {
    clearTimers();
    const all = current ? [...marks, { code: current, ch: letterOf(current) }] : marks;
    const m = morseOf(all);
    if (!m) return;
    onSend(telegramBody(m, speed.wpm));
    setMarks([]);
    setCurrent("");
    setTyped("");
  };
  const pickSpeed = (id: string) => {
    const s = SPEEDS.find((x) => x.id === id) ?? SPEEDS[0];
    setSpeed(s);
    try {
      localStorage.setItem(SPEED_KEY, s.id);
    } catch {
      /* fine */
    }
  };
  const guess = current ? (letterOf(current) !== "?" ? letterOf(current) : startsOf(current).length ? "…" : "?") : "";
  const empty = !marks.length && !current;

  return (
    <div className="tg-panel safe-bottom" role="group" aria-label="Telegraph">
      <div className="flex items-center gap-2 px-3 pt-2">
        <button type="button" aria-label="Close the telegraph" onClick={onClose} className="tg-icon">
          <X className="size-5" />
        </button>
        <span className={"tg-lamp" + (down ? " tg-lamp-on" : "")} aria-hidden />
        <span className="tg-title">Telegraph</span>
        <div className="ml-auto flex items-center gap-1" role="radiogroup" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={speed.id === s.id} onClick={() => pickSpeed(s.id)} className={"tg-speed" + (speed.id === s.id ? " tg-speed-on" : "")}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {/* The paper tape: each letter's code over the letter it reads as. */}
      <div ref={tape} className="tg-tape" aria-label="Your telegram so far" aria-live="polite">
        {empty ? (
          <p className="tg-hint">{mode === "key" ? "Tap the key for a dot, hold it for a dash. Pause and the letter's done. Tap Space between words." : "Type below and it goes as Morse."}</p>
        ) : null}
        {marks.map((m, i) =>
          m.code === "/" ? (
            <span key={i} className="tg-gap" aria-hidden />
          ) : (
            <span key={i} className="tg-cell">
              <Code code={m.code} />
              <span className="tg-ch">{m.ch}</span>
            </span>
          ),
        )}
        {current ? (
          <span className="tg-cell tg-cell-now">
            <Code code={current} />
            <span className="tg-ch">{guess}</span>
          </span>
        ) : null}
        {!empty ? <span className="tg-caret" aria-hidden /> : null}
      </div>
      <div className="flex items-center gap-1.5 px-3 pt-2">
        <button type="button" aria-label="Rub out the last letter" onClick={back} disabled={empty} className="tg-btn">
          <Delete className="size-[18px]" />
        </button>
        {mode === "key" ? (
          <button
            type="button"
            onClick={() => {
              clearTimers();
              commit();
              space();
            }}
            disabled={empty}
            className="tg-btn px-3 text-sm"
          >
            Space
          </button>
        ) : null}
        {mode === "key" ? (
          <button
            type="button"
            aria-label="Code chart"
            aria-pressed={chart}
            onClick={() => {
              setChart((c) => !c);
              setTarget(null);
            }}
            className={"tg-btn" + (chart ? " tg-btn-on" : "")}
          >
            <Grid3x3 className="size-[18px]" />
          </button>
        ) : null}
        {mode === "key" && chart ? (
          <button type="button" aria-label="Numbers in the chart" aria-pressed={numbers} onClick={toggleNumbers} className={"tg-btn px-2.5 text-xs" + (numbers ? " tg-btn-on" : "")}>
            123
          </button>
        ) : null}
        <button
          type="button"
          aria-label={mode === "key" ? "Type instead" : "Use the key"}
          onClick={() => {
            clearTimers();
            commit();
            // Typing carries on from what's on the tape.
            if (mode === "key") setTyped(marks.map((m) => m.ch).join("") + (current ? letterOf(current) : ""));
            setMode((m) => (m === "key" ? "type" : "key"));
            setChart(false);
          }}
          className="tg-btn"
        >
          {mode === "key" ? <Keyboard className="size-[18px]" /> : <span className="text-sm">Key</span>}
        </button>
        {full ? <span className="text-xs text-[#e8cf8a]">Tape's full</span> : null}
        <button type="button" onClick={send} disabled={empty} className="tg-send ml-auto">
          <Send className="size-4" /> Send
        </button>
      </div>
      {chart && mode === "key" ? (
        <>
          {/* The chart: a crib sheet. What you're keying narrows it down; a tap plays a letter and
              sets it as the guide, but you still key it in yourself. */}
          <div className="tg-chart" role="list" aria-label="Morse code chart: tap a letter to hear it and see how to key it">
            {CHART.filter(([ch]) => numbers || !/\d/.test(ch)).map(([ch, code]) => {
              const could = !current || startsOf(current).includes(ch);
              const is = current !== "" && letterOf(current) === ch;
              return (
                <button
                  key={ch}
                  type="button"
                  role="listitem"
                  aria-label={`${ch}: ${code.replace(/\./g, "dot ").replace(/-/g, "dash ").trim()}`}
                  aria-pressed={target === ch}
                  onClick={() => {
                    setTarget((t) => (t === ch ? null : ch));
                    void playMorse(code, Math.max(speed.wpm, 14));
                  }}
                  className={"tg-chart-cell" + (could ? "" : " tg-chart-dim") + (is ? " tg-chart-is" : "") + (target === ch ? " tg-chart-target" : "")}
                  // A pocket card: 13 letters to a line, 10 numbers to a line, all the same width overall.
                  style={{ gridColumn: /\d/.test(ch) ? "span 13" : "span 10" }}
                >
                  <span className="tg-chart-ch">{ch}</span>
                  <Code code={code} small />
                </button>
              );
            })}
          </div>
          {target ? <Guide target={target} keyed={current} /> : null}
        </>
      ) : null}
      {mode === "key" ? (
        <div
          role="button"
          tabIndex={0}
          aria-label="Telegraph key: tap for a dot, hold for a dash"
          className="tg-key"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            press();
          }}
          onPointerUp={lift}
          onPointerCancel={lift}
          onContextMenu={(e) => e.preventDefault()}
        >
          <KeyArt down={down} />
        </div>
      ) : (
        <div className="px-3 pt-3 pb-2">
          <input
            autoFocus
            value={typed}
            maxLength={110}
            onChange={(e) => {
              const text = e.target.value;
              if (morseOf(marksOf(text)).length > MAX_MORSE) return;
              setTyped(text);
              setMarks(marksOf(text));
              setCurrent("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Type your telegram"
            enterKeyHint="send"
            aria-label="Type your telegram"
            className="tg-type"
          />
        </div>
      )}
    </div>
  );
}

// Which telegrams you've decoded, so they stay decoded.
const OPENED = "telegram-decoded";
function opened(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(OPENED) || "[]") as string[]);
  } catch {
    return new Set();
  }
}
function markOpened(id: string) {
  try {
    localStorage.setItem(OPENED, JSON.stringify([...opened(), id].slice(-300)));
  } catch {
    /* fine */
  }
}

/** A telegram in the chat. Yours read out straight away; theirs you play or decode. */
export function ChatTelegramCard({ id, body, mine }: { id: string; body: string; mine: boolean }) {
  const t = useMemo(() => readTelegram(body), [body]);
  const words = useMemo(() => (t ? decodeWords(t.morse) : []), [t]);
  const plan = useMemo(() => (t ? schedule(t.morse, t.wpm) : null), [t]);
  const [shown, setShown] = useState(() => mine || opened().has(id));
  const [playing, setPlaying] = useState(false);
  /** How many letters have finished sounding while it plays. */
  const [upTo, setUpTo] = useState(-1);
  const [lit, setLit] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const raf = useRef(0);
  useEffect(
    () => () => {
      stop.current?.();
      cancelAnimationFrame(raf.current);
    },
    [],
  );
  if (!t || !plan) return <p className="break-words">{body.split("\n")[0]}</p>;
  const decoded = words.map((w) => w.map(([, l]) => l).join("")).join(" ");

  const play = () => {
    if (playing) {
      stop.current?.();
      cancelAnimationFrame(raf.current);
      setPlaying(false);
      setLit(false);
      return;
    }
    stop.current = playMorse(t.morse, t.wpm);
    setPlaying(true);
    setUpTo(0);
    const t0 = performance.now() + 50;
    const tick = () => {
      const el = performance.now() - t0;
      setLit(plan.marks.some((m) => el >= m.at && el < m.at + m.len));
      setUpTo(plan.letterEnds.filter((e) => e <= el).length);
      if (el < plan.total + 150) raf.current = requestAnimationFrame(tick);
      else {
        setPlaying(false);
        setLit(false);
        setShown(true);
        markOpened(id);
      }
    };
    raf.current = requestAnimationFrame(tick);
  };

  let n = -1;
  return (
    <div className="tg-card" aria-label={shown ? `Telegram: ${decoded}` : "Telegram"}>
      <div className="tg-card-head">
        <span className={"tg-lamp" + (lit ? " tg-lamp-on" : "")} aria-hidden />
        <span className="tg-card-title">Telegram</span>
        <span className="tg-card-wpm">{t.wpm} wpm</span>
        <button type="button" onClick={play} aria-label={playing ? "Stop" : "Play it"} className="tg-play">
          {playing ? <Square className="size-3.5" fill="currentColor" /> : <Play className="size-3.5" fill="currentColor" />}
        </button>
      </div>
      <div className="tg-card-words">
        {words.map((w, wi) => (
          <span key={wi} className="tg-word">
            {w.map(([code, ch]) => {
              n += 1;
              const done = shown || (playing && n < upTo);
              const now = playing && n === upTo;
              return (
                <span key={n} className={"tg-cell" + (now ? " tg-cell-now" : "")}>
                  <Code code={code} />
                  <span className={"tg-ch" + (done ? "" : " tg-ch-blank")}>{done ? ch : "_"}</span>
                </span>
              );
            })}
          </span>
        ))}
      </div>
      {!shown && !playing ? (
        <button
          type="button"
          className="tg-decode"
          onClick={() => {
            setShown(true);
            markOpened(id);
          }}
        >
          Decode
        </button>
      ) : null}
    </div>
  );
}
