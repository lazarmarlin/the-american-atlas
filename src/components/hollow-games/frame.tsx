/**
 * The frame every Hollow Creek game screen sits in: a back button, the place's name, whoever keeps the
 * place talking at the top (tap their finished line to send them away and the screen grows into the room
 * they took; their face in the header calls them back), and the screen itself below.
 *
 * It sits over the town (z 66) in paper and ink whatever theme the app is in: `.hollow-paper` gives
 * anything the app already has, drawn inside, the town's colours.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Talk } from "@/components/talk";
import { useWallet } from "@/lib/hunt-wallet";
import { useBackClose } from "@/lib/sheet-back";
import { portraitOf, voiceOf } from "@/lib/hollow-creek";

export const PAPER = "#f5eede";
export const INK = "#2a2620";
export const MUTED = "#6b6455";
export const CARD = "#fbf7ee";
export const GOLD = "#e2b15a";

export type Keeper = { who: string; says: string; mark: string; tint: string };

/** A keeper's line, once heard, stays put away this long: back out and in again and they don't repeat it. */
const QUIET_FOR = 30 * 60_000;
/** A finished line puts itself away after this long. */
const LINGER = 2600;
const heardKey = (title: string) => `keeper-heard:${title}`;
const heard = (title: string, says: string) => {
  try {
    const was = JSON.parse(localStorage.getItem(heardKey(title)) ?? "null") as { says: string; at: number } | null;
    return Boolean(was && was.says === says && Date.now() - was.at < QUIET_FOR);
  } catch {
    return false;
  }
};
const markHeard = (title: string, says: string) => {
  try {
    localStorage.setItem(heardKey(title), JSON.stringify({ says, at: Date.now() }));
  } catch {
    // Fine: they'll say it again next time.
  }
};

export function GameFrame({
  title,
  sub,
  keeper,
  onBack,
  right,
  children,
}: {
  title: string;
  sub: string;
  keeper: Keeper;
  onBack: () => void;
  /** Instead of your cash, top right. */
  right?: ReactNode;
  children: ReactNode;
}) {
  useBackClose(onBack);
  const cash = useWallet((s) => s.wallet?.cash ?? null);
  const [talk, setTalk] = useState(() => typeof window === "undefined" || !heard(title, keeper.says));
  // A new line (the keeper answering something you did) comes back out, unless it was just heard.
  const lastSays = useRef(keeper.says);
  useEffect(() => {
    if (lastSays.current === keeper.says) return;
    lastSays.current = keeper.says;
    if (!heard(title, keeper.says)) setTalk(true);
  }, [title, keeper.says]);
  const hide = useRef<number | null>(null);
  useEffect(() => () => void (hide.current != null && window.clearTimeout(hide.current)), []);
  const putAway = () => {
    if (hide.current != null) window.clearTimeout(hide.current);
    hide.current = null;
    markHeard(title, keeper.says);
    setTalk(false);
  };
  const finished = () => {
    markHeard(title, keeper.says);
    if (hide.current != null) window.clearTimeout(hide.current);
    hide.current = window.setTimeout(putAway, LINGER);
  };
  const face = portraitOf(keeper.who);
  const voice = voiceOf(keeper.who);
  return (
    <div
      role="dialog"
      aria-label={title}
      className="journal hollow-paper fixed inset-0 z-[66] flex flex-col"
      style={{ background: PAPER, color: INK }}
    >
      <header className="safe-top flex shrink-0 items-center gap-2.5 px-3.5 pt-3.5 pb-2">
        <button type="button" onClick={onBack} aria-label="Back" className="screen-back">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-serif text-[24px] leading-tight font-semibold">{title}</h1>
          <p className="truncate text-[13px]" style={{ color: MUTED }}>
            {sub}
          </p>
        </div>
        {!talk ? (
          <button
            type="button"
            onClick={() => {
              if (hide.current != null) window.clearTimeout(hide.current);
              hide.current = null;
              setTalk(true);
            }}
            aria-label={`Call ${keeper.who.split(",")[0]} back`}
            className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full border-2 font-serif font-semibold"
            style={{ background: keeper.tint, borderColor: keeper.tint, color: CARD }}
          >
            {face ? <img src={face} alt="" className="-mt-[10%] -ml-[30%] w-[160%] max-w-none" /> : keeper.mark}
          </button>
        ) : null}
        {right ?? (cash != null ? <span className="flex h-8 shrink-0 items-center rounded-full border px-3 text-[13px] font-semibold tabular-nums" style={{ borderColor: INK }}>${cash.toLocaleString()}</span> : null)}
      </header>
      <div className="grid shrink-0 transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none" style={{ gridTemplateRows: talk ? "1fr" : "0fr" }}>
        <div className="min-h-0 overflow-hidden">
          <div className="px-3.5 pb-2.5">
            <Talk who={keeper.who} text={keeper.says} face={face ? { src: face, zoom: true } : null} mark={keeper.mark} tint={keeper.tint} pitch={voice.pitch} voiceId={voice.id} onDone={finished} onDismiss={putAway} />
          </div>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col pb-[max(0.5rem,env(safe-area-inset-bottom))]">{children}</div>
    </div>
  );
}

/** A note that floats up from the bottom for a moment: "Bought: a tripod." */
export function Toast({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="status" className="pointer-events-none fixed inset-x-6 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[90] rounded-xl px-4 py-3 text-center text-sm font-medium shadow-lg" style={{ background: INK, color: PAPER }}>
      {text}
    </p>
  );
}
