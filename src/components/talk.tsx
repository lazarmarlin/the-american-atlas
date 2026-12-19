/**
 * Someone talking, in Hollow Creek and on the Long Road: their face at the side, and the line typed out
 * as they say it, with a blip of their voice. Tap the words to skip to the end. With reduced motion
 * the whole line shows at once.
 */
import { useEffect, useRef, useState } from "react";
import { voice } from "@/lib/sfx";

const CPS = 38; // letters a second

export function Talk({
  who,
  text,
  face,
  mark,
  tint,
  pitch = 1,
  voiceId,
  quiet = false,
  onDone,
  onDismiss,
}: {
  who: string;
  text: string;
  /** A portrait (zoomed to the face) or a drawn badge; else the letter in a circle. */
  face?: { src: string; zoom?: boolean } | null;
  mark?: string;
  tint?: string;
  /** Their voice: 1 is middling, lower is deeper. */
  pitch?: number;
  /** Their custom voice file, if there is one (voice-<id>.mp3). */
  voiceId?: string | null;
  /** No voice (a sign, the narrator). */
  quiet?: boolean;
  onDone?: () => void;
  /** Tapping the finished line puts them away (a game screen grows into the room they took). */
  onDismiss?: () => void;
}) {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [shown, setShown] = useState(reduced ? text.length : 0);
  const done = shown >= text.length;
  const doneSent = useRef(false);
  useEffect(() => {
    setShown(reduced ? text.length : 0);
    doneSent.current = false;
  }, [text, reduced]);
  useEffect(() => {
    if (done) {
      if (!doneSent.current) {
        doneSent.current = true;
        onDone?.();
      }
      return;
    }
    const t = window.setTimeout(() => {
      // Spaces and punctuation go by quickly; a full stop or a dash takes a breath.
      const next = text[shown] ?? "";
      if (!quiet && /[a-z0-9]/i.test(next) && shown % 2 === 0) voice(pitch, next, voiceId ?? undefined);
      setShown((n) => n + 1);
    }, /[.!?…—]/.test(text[shown - 1] ?? "") ? 220 : 1000 / CPS);
    return () => window.clearTimeout(t);
  }, [shown, done, text, pitch, quiet, onDone, voiceId]);

  return (
    <div className="flex items-start gap-2.5">
      {face ? (
        <span aria-hidden className="size-14 shrink-0 overflow-hidden rounded-full border-2 bg-[#f5eede]" style={{ borderColor: tint ?? "#2a2620" }}>
          <img src={face.src} alt="" className={face.zoom ? "-mt-[10%] -ml-[30%] w-[160%] max-w-none" : "size-full scale-[1.3]"} />
        </span>
      ) : (
        <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full font-serif text-xl font-semibold text-[#fbf7ee]" style={{ background: tint ?? "#2a2620" }}>
          {mark ?? who[0]}
        </span>
      )}
      <button
        type="button"
        onClick={() => (done && onDismiss ? onDismiss() : setShown(text.length))}
        aria-label={done ? (onDismiss ? `${who}: ${text} Tap to send ${who.split(",")[0]} away.` : `${who}: ${text}`) : `${who} is talking. Tap to show the whole line.`}
        className="relative min-w-0 flex-1 rounded-[4px_16px_16px_16px] bg-[#efe7d4] px-3 py-2.5 text-left"
      >
        <span className="block text-[12px] font-semibold text-[#6b6455]">{who}</span>
        {/* The whole line holds the bubble's size from the start, so nothing below jumps as it types. */}
        <span className="relative mt-0.5 block text-[14px] leading-snug">
          <span className="invisible" aria-hidden>
            {text}
          </span>
          <span className="absolute inset-0" aria-live="polite">
            {text.slice(0, shown)}
            {done ? null : <span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-[#6b6455] align-baseline" />}
          </span>
        </span>
      </button>
    </div>
  );
}
