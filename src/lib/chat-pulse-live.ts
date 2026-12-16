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
/** Typing counts for this long after the last key. */
const TYPING_MS = 5000;

/**
 * Keeps the open chat's pulse going. Returns what to call as the message box changes (the box
 * keeps its own text, so typing doesn't redraw the chat).
 */
export function useChatPulse(thread: Thread): (draft: string) => void {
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
      chatPulse({ data: { thread, typing: now, zone, streak: askStreak } })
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
        .catch(() => {
          // A server from before this (or no signal): try less and less often.
          misses += 1;
        })
        .finally(() => {
          inFlight = false;
          // Someone else in the chat: their typing dots matter, so check twice as often.
          const busyChat = (usePulse.getState().pulse?.here.length ?? 0) > 0;
          if (!dead) timer = window.setTimeout(beat, misses ? Math.min(60000, EVERY_MS * 2 ** misses) : busyChat ? EVERY_MS / 2 : EVERY_MS);
        });
    };
    kick.current = beat;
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
      gone();
      if (usePulse.getState().key === key) usePulse.setState({ key: null, pulse: null });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return noteDraft;
}
