// Message effects: how a text arrives (long-press the send button to pick one). Each plays once,
// the first time the message is on screen, and not at all with reduce motion on.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Fx } from "@/lib/chat-tags";

export const FX_INFO: Record<Fx, { label: string; icon: string; ms: number }> = {
  slam: { label: "Slam", icon: "💥", ms: 700 },
  bounce: { label: "Bounce", icon: "🏀", ms: 1100 },
  whisper: { label: "Whisper", icon: "🤫", ms: 1800 },
  balloon: { label: "Balloon", icon: "🎈", ms: 2600 },
  airplane: { label: "Paper plane", icon: "🛩️", ms: 1700 },
  shatter: { label: "Shatter", icon: "🪟", ms: 1800 },
  confetti: { label: "Confetti", icon: "🎉", ms: 1600 },
  hearts: { label: "Heart rain", icon: "💕", ms: 2600 },
  gravity: { label: "Drop", icon: "🪨", ms: 1100 },
  boomerang: { label: "Boomerang", icon: "🪃", ms: 1500 },
  typewriter: { label: "Typewriter", icon: "⌨️", ms: 0 },
  melt: { label: "Melt", icon: "🫠", ms: 2200 },
};

const SEEN = "atlas-fx-seen";
const seenIds = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) || "[]") as string[];
  } catch {
    return [];
  }
};
function markSeen(id: string) {
  try {
    const ids = seenIds().filter((x) => x !== id);
    ids.push(id);
    localStorage.setItem(SEEN, JSON.stringify(ids.slice(-400)));
  } catch {
    /* fine: it may play again */
  }
}
const calm = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Little pieces flying out of (or raining over) the message. */
function Burst({ kind, at }: { kind: "confetti" | "hearts"; at: DOMRect }) {
  const pieces = Array.from({ length: kind === "hearts" ? 22 : 30 }, (_, i) => i);
  const colors = ["#e2b15a", "#c96b9a", "#4f9d8c", "#5b7fd1", "#d9643a"];
  return createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      {pieces.map((i) =>
        kind === "hearts" ? (
          <span
            key={i}
            className="fx-heart absolute text-xl"
            style={{ left: `${(i * 37) % 100}%`, top: -30, animationDelay: `${(i % 7) * 140}ms`, animationDuration: `${1600 + ((i * 53) % 900)}ms` }}
          >
            {["💕", "❤️", "💖", "💗"][i % 4]}
          </span>
        ) : (
          <span
            key={i}
            className="fx-confetti absolute block h-2.5 w-1.5 rounded-[1px]"
            style={
              {
                left: at.left + at.width / 2,
                top: at.top + at.height / 2,
                background: colors[i % colors.length],
                "--dx": `${Math.cos((i / pieces.length) * Math.PI * 2) * (90 + ((i * 29) % 80))}px`,
                "--dy": `${Math.sin((i / pieces.length) * Math.PI * 2) * (70 + ((i * 41) % 70)) - 40}px`,
                "--r": `${(i * 67) % 720}deg`,
              } as React.CSSProperties
            }
          />
        ),
      )}
    </div>,
    document.body,
  );
}

export function FxText({ id, effect, text, children }: { id: string; effect: Fx; text: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);
  const [typed, setTyped] = useState<number | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [popped, setPopped] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || calm() || seenIds().includes(id)) return;
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        markSeen(id);
        setBox(node.getBoundingClientRect());
        setPlaying(true);
        if (effect === "slam") {
          const list = node.closest(".chat-messages");
          list?.classList.add("fx-shake");
          window.setTimeout(() => list?.classList.remove("fx-shake"), 450);
          navigator.vibrate?.(40);
        }
        if (effect === "typewriter") {
          let n = 0;
          setTyped(0);
          const timer = window.setInterval(() => {
            n += 1;
            setTyped(n);
            if (n >= text.length) {
              window.clearInterval(timer);
              window.setTimeout(() => setTyped(null), 300);
            }
          }, Math.max(25, Math.min(90, 1800 / Math.max(1, text.length))));
          return;
        }
        window.setTimeout(() => setPlaying(false), FX_INFO[effect].ms);
      },
      { threshold: 0.6 },
    );
    seen.observe(node);
    return () => seen.disconnect();
  }, [id, effect, text]);

  if (effect === "typewriter") {
    return (
      <span ref={ref} className="break-words" data-fx={effect}>
        {typed === null ? children : (
          <>
            {text.slice(0, typed)}
            <span className="fx-caret">▍</span>
          </>
        )}
      </span>
    );
  }
  return (
    <span ref={ref} className="relative inline-block max-w-full break-words" data-fx={effect}>
      <span className={"inline-block max-w-full " + (playing ? `fx-${effect}` : "")}>{children}</span>
      {playing && effect === "balloon" && !popped ? (
        <button
          type="button"
          aria-label="Pop the balloon"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setPopped(true);
            navigator.vibrate?.(20);
          }}
          className="fx-balloon-up absolute -top-2 right-0 text-3xl"
        >
          🎈
        </button>
      ) : null}
      {playing && effect === "airplane" ? (
        <span aria-hidden className="fx-plane absolute -top-3 left-0 text-2xl">
          🛩️
        </span>
      ) : null}
      {playing && effect === "boomerang" ? (
        <span aria-hidden className="fx-boomerang-toy absolute top-0 right-0 text-xl">
          🪃
        </span>
      ) : null}
      {playing && effect === "shatter" ? (
        <span aria-hidden className="pointer-events-none absolute inset-0">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="fx-shard absolute inset-0" style={{ clipPath: SHARDS[i], animationDelay: `${i * 40}ms`, "--sx": `${(i - 2.5) * 14}px`, "--sr": `${(i % 2 ? 1 : -1) * (20 + i * 9)}deg` } as React.CSSProperties}>
              {children}
            </span>
          ))}
        </span>
      ) : null}
      {playing && popped ? (
        <span aria-hidden className="fx-pop absolute -top-3 right-0 text-2xl">
          💥
        </span>
      ) : null}
      {playing && box && (effect === "confetti" || effect === "hearts") ? <Burst kind={effect} at={box} /> : null}
    </span>
  );
}

const SHARDS = [
  "polygon(0 0, 40% 0, 25% 55%, 0 40%)",
  "polygon(40% 0, 75% 0, 55% 45%, 25% 55%)",
  "polygon(75% 0, 100% 0, 100% 50%, 55% 45%)",
  "polygon(0 40%, 25% 55%, 35% 100%, 0 100%)",
  "polygon(25% 55%, 55% 45%, 70% 100%, 35% 100%)",
  "polygon(55% 45%, 100% 50%, 100% 100%, 70% 100%)",
];

/** The row of effects, over the send button while you hold it. */
export function FxPicker({ onPick, onClose }: { onPick: (fx: Fx) => void; onClose: () => void }) {
  return (
    <>
      <button type="button" aria-label="Close effects" className="fixed inset-0 z-[55] cursor-default" onClick={onClose} />
      <div role="menu" aria-label="Send with an effect" className="absolute right-0 bottom-full z-[56] mb-2 grid w-[min(20rem,calc(100vw-1.5rem))] grid-cols-4 gap-1 rounded-2xl border border-line bg-bg p-2 shadow-xl">
        <p className="col-span-4 px-1 pb-1 text-xs text-muted">Send with an effect</p>
        {(Object.keys(FX_INFO) as Fx[]).map((fx) => (
          <button key={fx} type="button" role="menuitem" onClick={() => onPick(fx)} className="flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] leading-tight text-muted active:bg-elevated">
            <span className="text-xl" aria-hidden>
              {FX_INFO[fx].icon}
            </span>
            {FX_INFO[fx].label}
          </button>
        ))}
      </div>
    </>
  );
}
