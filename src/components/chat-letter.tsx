// Slow mail: a letter that travels (carrier pigeon, Pony Express or airmail) and arrives after a
// trip worked out from how far apart you are. A postmark from the town it was written in and a
// stamp of the county. Sealed like a time capsule until it lands (src/lib/capsules.ts).
import { useEffect, useState } from "react";
import { CAPSULE_MAX, SPEEDS, milesBetween, openCapsule, travelMinutes, unlockWords, type CapsuleTag, type Speed } from "@/lib/capsules";

export const LETTER_MAX = 1200;
const CARRIER: Record<Speed, string> = { pigeon: "🕊️", pony: "🐎", air: "✈️" };

function leftText(ms: number) {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.floor(h / 24)} day${h >= 48 ? "s" : ""} ${h % 24} hr`;
}

function Stamp({ tag }: { tag: CapsuleTag }) {
  const [county, state] = (tag.st ?? "").split("|");
  return (
    <div className="relative grid h-14 w-12 shrink-0 place-items-center rounded-[3px] bg-[#f4e3c8] p-1 text-center text-[#5b3a1c] shadow-sm outline-2 outline-offset-[-3px] outline-dashed outline-[#b9863c]/70" aria-label={county ? `A stamp of ${county}` : "A stamp"}>
      <span className="text-lg leading-none" aria-hidden>
        {CARRIER[tag.sp ?? "pony"]}
      </span>
      <span className="line-clamp-2 text-[7px] leading-[1.1] font-semibold uppercase">{county || "U.S. Mail"}</span>
      {state ? <span className="text-[7px] font-bold">{state}</span> : null}
    </div>
  );
}

/** The trip so far: a dotted line from where it was written to where it's going, the carrier along it. */
function Route({ tag, now }: { tag: CapsuleTag; now: number }) {
  const start = tag.t ?? now;
  const end = tag.u ?? now;
  const done = Math.max(0, Math.min(1, (now - start) / Math.max(1, end - start)));
  const x = 14 + done * 212;
  const y = 36 - Math.sin(done * Math.PI) * 22;
  const miles = tag.f && tag.to ? Math.round(milesBetween(tag.f, tag.to)) : null;
  return (
    <svg viewBox="0 0 240 58" className="mt-2 w-full" aria-label={`${Math.round(done * 100)}% of the way`}>
      <path d="M14 36 Q120 -8 226 36" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="3 4" />
      <circle cx="14" cy="36" r="3.5" fill="#9b2f2f" />
      <circle cx="226" cy="36" r="3.5" fill="currentColor" fillOpacity="0.5" />
      <text x={x} y={y + 2} textAnchor="middle" fontSize="16">
        {CARRIER[tag.sp ?? "pony"]}
      </text>
      <text x="14" y="56" fontSize="8" fill="currentColor" fillOpacity="0.7">
        {tag.pm ? tag.pm.split(",")[0] : "Sent"}
      </text>
      <text x="226" y="56" fontSize="8" textAnchor="end" fill="currentColor" fillOpacity="0.7">
        {miles ? `${miles.toLocaleString()} mi` : "To you"}
      </text>
    </svg>
  );
}

export function LetterCard({ tag, mine, words, onOpened }: { tag: CapsuleTag; mine: boolean; words: string | null; onOpened: (text: string) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const arrived = (tag.u ?? 0) <= now;
  useEffect(() => {
    if (arrived) return;
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, [arrived]);

  async function open() {
    setBusy(true);
    setNote(null);
    try {
      const result = await openCapsule({ data: { id: tag.id } });
      if (!result.open) {
        setNote("Not here yet.");
        return;
      }
      onOpened(await unlockWords(tag.c, result.key));
    } catch {
      setNote("Couldn't open it just now.");
    } finally {
      setBusy(false);
    }
  }

  const sent = new Date(tag.t ?? 0).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <div className="w-64 py-0.5" data-testid="letter-card" data-state={arrived ? "arrived" : "travelling"}>
      <div className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">{arrived ? (mine ? "Delivered" : "A letter came") : `${SPEEDS[tag.sp ?? "pony"].label}`}</p>
          <p className="text-xs opacity-75">{arrived ? `Sent ${sent}` : `Arrives in ${leftText((tag.u ?? now) - now)}`}</p>
          {tag.pm ? (
            <p className="mt-1 inline-block -rotate-3 rounded-full border border-current/40 px-2 py-0.5 text-[10px] tracking-wide uppercase opacity-70" aria-label={`Postmarked ${tag.pm}`}>
              {tag.pm} · {sent}
            </p>
          ) : null}
        </div>
        <Stamp tag={tag} />
      </div>
      {!arrived ? <Route tag={tag} now={now} /> : null}
      {words ? (
        <div className="mt-2 rounded-md px-3 py-2 text-[#2b2118]" style={{ background: "repeating-linear-gradient(#fbf6ea 0 22px, #e7dcc4 22px 23px)" }}>
          <p className="font-serif text-[15px] leading-[23px] break-words whitespace-pre-line" data-testid="letter-words">
            {words}
          </p>
          {mine && !arrived ? <p className="mt-1 text-[11px] text-[#6b5a44]">On its way: they can read it when it arrives.</p> : null}
        </div>
      ) : arrived && !mine ? (
        <button type="button" disabled={busy} onClick={() => void open()} className="mt-2 inline-flex h-9 items-center rounded-full bg-[#9b2f2f] px-4 text-sm font-medium text-[#f4e3c8] active:opacity-80 disabled:opacity-50">
          {busy ? "Opening…" : "Open the letter"}
        </button>
      ) : null}
      {note ? <p className="mt-1 text-xs opacity-80">{note}</p> : null}
    </div>
  );
}

export type LetterDraft = { words: string; speed: Speed };

export function LetterMaker({ miles, from, onSend }: { miles: number | null; from: string | null; onSend: (draft: LetterDraft) => void }) {
  const [words, setWords] = useState("");
  const [speed, setSpeed] = useState<Speed>("pony");
  const text = words.trim();
  return (
    <div>
      <textarea
        autoFocus
        value={words}
        onChange={(event) => setWords(event.target.value.slice(0, LETTER_MAX))}
        placeholder="Dear friend,"
        rows={7}
        className="w-full resize-none rounded-lg border border-line px-3 py-2 font-serif text-lg leading-[27px] text-[#2b2118] outline-none placeholder:text-[#8a7a62]"
        style={{ background: "repeating-linear-gradient(#fbf6ea 0 26px, #e7dcc4 26px 27px)", backgroundAttachment: "local" }}
      />
      <p className="text-right text-[11px] text-faint">{LETTER_MAX - words.length}</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="How it travels">
        {(Object.keys(SPEEDS) as Speed[]).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={speed === s} onClick={() => setSpeed(s)} className={"flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2 text-xs " + (speed === s ? "border-ink bg-elevated" : "border-line text-muted")}>
            <span className="text-xl" aria-hidden>
              {CARRIER[s]}
            </span>
            {SPEEDS[s].label}
            <span className="text-[10px] text-faint">{leftText(travelMinutes(s, miles) * 60_000)}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">
        {miles == null ? "Not sure how far apart you are, so it's timed as if 300 miles." : miles < 5 ? "You're close by, so it takes the shortest trip." : `${Math.round(miles).toLocaleString()} miles apart.`} {from ? `Postmarked ${from}.` : ""}
      </p>
      <button type="button" disabled={!text} onClick={() => text && onSend({ words: text, speed })} className="mt-3 h-12 w-full rounded-full bg-[#9b2f2f] text-base font-medium text-[#f4e3c8] disabled:opacity-40">
        Seal and post
      </button>
    </div>
  );
}

export { CAPSULE_MAX };
