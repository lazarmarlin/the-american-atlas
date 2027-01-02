/**
 * The open chat's heartbeat: every few seconds (and right away when you start
 * typing) it tells the server you're here, and hears who else is and how the
 * streak stands. Leaving the chat, or the app going to the background, says
 * you've gone, so your avatar leaves their screen straight away.
 */
import { useEffect, useRef } from "react";
import { create } from "zustand";
import { chatPulse, myStreaks, myZone, type ChatPulse, type Streak } from "@/lib/chat-pulse";
import type { Thread } from "@/lib/messages";
import { useSettings } from "@/lib/atlas-settings";

type PulseState = { key: string | null; pulse: ChatPulse | null };

export const usePulse = create<PulseState>(() => ({ key: null, pulse: null }));

const keyOf = (thread: Thread) => `${thread.kind}:${thread.id}`;

/** This chat's pulse, if it's the one open. */
export function usePulseFor(thread: Thread) {
  const key = keyOf(thread);
  return usePulse((state) => (state.key === key ? state.pulse : null));
}

const EVERY_MS = 4000;
/** The streak's looked at this often while the chat's open (it changes once a day at most). */
const STREAK_EVERY_MS = 3 * 60_000;
let streakWanted = false;
/** A new message in the open chat (it may have kept the streak going): the next beat works it out again. */
export function streakMayHaveChanged() {
  streakWanted = true;
  streaksJob = null;
}

/**
 * Your streaks with every friend (the chat list, the friends row, streak alerts), shared: worked out
 * at most every five minutes (it reads months of chats; a streak changes once a day at most), and
 * again straight after a new message.
 */
let streaksJob: { at: number; job: Promise<Record<string, Streak>> } | null = null;
const STREAKS_EVERY_MS = 5 * 60_000;
export function loadStreaks(): Promise<Record<string, Streak>> {
  if (!streaksJob || Date.now() - streaksJob.at > STREAKS_EVERY_MS) {
    const job = myStreaks({ data: { zone: myZone() } });
    streaksJob = { at: Date.now(), job };
    job.catch(() => {
      if (streaksJob?.job === job) streaksJob = null;
    });
  }
  return streaksJob.job;
}
/**
 * What you're drawing on the open chat right now (chat-ink.tsx), for the next beats to carry so the
 * others watch it appear. Beats come faster while it's set.
 */
let pointer: { key: string; me: string; text: string } | null = null;
export function setLivePointer(thread: Thread | null, me = "", text: string | null = null) {
  const was = pointer;
  pointer = thread && text ? { key: keyOf(thread), me, text } : null;
  if (!was && pointer) kickNow?.();
}
let kickNow: (() => void) | null = null;

/** A shooting star you just sent (chat-sky.tsx): it goes out with the next beat, straight away. */
let star: { key: string; x: number } | null = null;
export function sendSkyStar(thread: Thread, x: number) {
  star = { key: keyOf(thread), x: Math.min(1, Math.max(0, x)) };
  kickNow?.();
}
/** Your Living sky switches, as the chat's heartbeat carries them (sky-share.ts). */
function mySky() {
  const s = useSettings.getState();
  return [...(s.livingSky ? ["sky"] : []), ...s.skyFx];
}
/** Beats this often while someone in the chat is drawing. */
const DRAWING_MS = 700;

/** Typing counts for this long after the last key. */
const TYPING_MS = 5000;

/** The server says this isn't your chat to write in any more (friend-chat.tsx looks again). */
export const THREAD_REFUSED = "atlas-thread-refused";

/**
 * Keeps the open chat's pulse going. Returns what to call as the message box changes (the box
 * keeps its own text, so typing doesn't redraw the chat).
 */
export function useChatPulse(thread: Thread, on = true): (draft: string) => void {
  const typedAt = useRef(0);
  const sentTyping = useRef(false);
  const kick = useRef<() => void>(() => undefined);
  const key = keyOf(thread);

  const noteDraft = useRef((draft: string) => {
    if (!draft.trim()) {
      const was = typedAt.current;
      typedAt.current = 0;
      if (was && sentTyping.current) kick.current();
      return;
    }
    typedAt.current = Date.now();
    // Started typing: say so now, not at the next check.
    if (!sentTyping.current) kick.current();
  }).current;

  useEffect(() => {
    // An old chat, for reading only: nobody's here.
    if (!on) return;
    let dead = false;
    let inFlight = false;
    let misses = 0;
    let timer = 0;
    let streakAt = 0;
    usePulse.setState({ key, pulse: null });
    const zone = myZone();
    const typing = () => typedAt.current > 0 && Date.now() - typedAt.current < TYPING_MS;
    const beat = () => {
      window.clearTimeout(timer);
      if (dead) return;
      if (document.visibilityState !== "visible") return;
      if (inFlight) {
        timer = window.setTimeout(beat, 300);
        return;
      }
      inFlight = true;
      const now = typing();
      // The streak: when the chat opens and every few minutes, not every beat.
      const askStreak = streakWanted || Date.now() - streakAt > STREAK_EVERY_MS;
      streakWanted = false;
      const mine = pointer && pointer.key === key ? pointer : null;
      // In a friend chat the drawing is sealed like a message (when encryption is set up).
      const drawing = !mine
        ? Promise.resolve(null)
        : thread.kind === "friend"
          ? // Sealed when the chat is encrypted; plain when it isn't (like its messages).
            import("@/lib/e2e-client").then(({ sealText }) => sealText(mine.me, thread.id, mine.text)).catch(() => mine.text)
          : Promise.resolve(mine.text);
      drawing
        .then((sealedPointer) => {
          const shot = star && star.key === key ? star : null;
          return chatPulse({ data: { thread, typing: now, zone, streak: askStreak, sky: mySky(), ...(shot ? { star: true, starX: shot.x } : {}), ...(sealedPointer ? { pointer: sealedPointer } : {}) } }).then((got) => {
            if (shot && star === shot) star = null;
            return got;
          });
        })
        .then((got) => {
          misses = 0;
          sentTyping.current = now;
          if (askStreak) streakAt = Date.now();
          const had = usePulse.getState();
          const pulse = got.kept ? { ...got, kept: undefined, streak: had.key === key ? had.pulse?.streak ?? null : null } : got;
          // Unchanged (most beats): leave it, so nothing redraws.
          const cur = usePulse.getState();
          if (!dead && (cur.key !== key || JSON.stringify(cur.pulse) !== JSON.stringify(pulse))) usePulse.setState({ key, pulse });
        })
        .catch((err) => {
          if (!dead && /only message a friend/.test(err instanceof Error ? err.message : "")) window.dispatchEvent(new Event(THREAD_REFUSED));
          // A server from before this (or no signal): try less and less often.
          misses += 1;
        })
        .finally(() => {
          inFlight = false;
          // Someone else in the chat: their typing dots matter, so check twice as often.
          const here = usePulse.getState().pulse?.here ?? [];
          const busyChat = here.length > 0;
          // Someone drawing (you, or them): quick beats, so it looks live.
          const drawingNow = (pointer && pointer.key === key) || here.some((p) => p.pointer);
          if (!dead) timer = window.setTimeout(beat, misses ? Math.min(60000, EVERY_MS * 2 ** misses) : drawingNow ? DRAWING_MS : busyChat ? EVERY_MS / 2 : EVERY_MS);
        });
    };
    kick.current = beat;
    kickNow = beat;
    const gone = () => {
      void chatPulse({ data: { thread, gone: true, zone } }).catch(() => undefined);
    };
    const seen = () => {
      if (document.visibilityState === "visible") beat();
      else gone();
    };
    beat();
    document.addEventListener("visibilitychange", seen);
    return () => {
      dead = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
      kick.current = () => undefined;
      if (kickNow === beat) kickNow = null;
      gone();
      if (usePulse.getState().key === key) usePulse.setState({ key: null, pulse: null });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);
  return noteDraft;
}
