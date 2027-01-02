/**
 * The games that play themselves in Drive mode, for anyone with the boards:
 * name that county and state trivia (read aloud a mile or two before the
 * line, answered as you cross it), and the state line guess (settled on
 * crossing). Nothing happens unless you have one of those boards.
 *
 * Nobody taps anything on the move: who got them right is one list when the
 * drive ends. Only someone who's said they're a passenger gets answer buttons.
 */
import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import type { StateInfo } from "@/lib/atlas-model";
import { countyAhead, countyAtPoint, type CountyQuestion } from "@/lib/next-county";
import { triviaFor } from "@/lib/state-facts";
import { heading, speedMph } from "@/lib/motion";
import { sayPassenger, useQuietDrive } from "@/lib/quiet-drive";
import { announce } from "@/lib/voice";
import { Sheet } from "@/components/friend-chat";
import type { MyGames } from "@/lib/boards";

type Fix = { lat: number; lon: number };
type Games = MyGames;
/** `county`/`state`: where it's answered (crossing into that county, or that state). */
type Question = { kind: "county" | "trivia"; key: string; q: string; answer: string; choices: string[]; at: number; county: string; state: string; tapped?: boolean };
/** Asked out loud this drive and answered at the line: scored when it ends. */
export type Asked = { kind: "county" | "trivia"; key: string; q: string; answer: string };

/** Never got to the line (turned off, stopped for lunch): forgotten, and not counted. */
const MISS_AFTER = 10 * 60_000;
const TALLY = "atlas.drive-tally";
const TALLY_KEEP = 12 * 3600_000;

function readTally(): Asked[] {
  try {
    const raw = JSON.parse(localStorage.getItem(TALLY) ?? "null") as { at: number; rows: Asked[] } | null;
    return raw && Date.now() - raw.at < TALLY_KEEP && Array.isArray(raw.rows) ? raw.rows : [];
  } catch {
    return [];
  }
}
function keepTally(rows: Asked[]) {
  try {
    if (rows.length) localStorage.setItem(TALLY, JSON.stringify({ at: Date.now(), rows }));
    else localStorage.removeItem(TALLY);
  } catch {
    /* this visit only */
  }
}

const orList = (rows: string[]) => rows.join(", or ");

// The hook and its quiz card share their private types, so they live together.
// eslint-disable-next-line react-refresh/only-export-components
export function useDriveGames({ driving, fix, states }: { driving: boolean; fix: Fix | null; states: StateInfo[] | null }) {
  const [games, setGames] = useState<Games | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [result, setResult] = useState<{ right: boolean; answer: string } | null>(null);
  const [tally, setTally] = useState<Asked[]>(() => (typeof window === "undefined" ? [] : readTally()));
  const stateWas = useRef<string | null>(null);
  const placeAt = useRef<{ lat: number; lon: number; t: number } | null>(null);
  const countyAt = useRef<{ lat: number; lon: number; t: number } | null>(null);
  const asked = useRef(new Set<string>());
  const open = useRef<Question[]>([]);
  open.current = questions;

  // Which games you have: on entering Drive mode, then every 10 minutes.
  useEffect(() => {
    if (!driving) {
      setQuestions([]);
      stateWas.current = null;
      asked.current.clear();
      return;
    }
    let live = true;
    // Off screen nothing is asked, so nothing is checked either (it looks again on coming back).
    const load = () =>
      document.visibilityState !== "visible"
        ? undefined
        : import("@/lib/boards")
        .then((mod) => mod.myGames())
        .then((next) => live && setGames(next))
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 600_000);
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [driving]);

  const any = !!games && (!!games.county || !!games.trivia || games.guess.length > 0);

  // Across a line: say the answers it settles, and settle the state line guess.
  useEffect(() => {
    if (!driving || !any || !fix || !states) return;
    const prev = placeAt.current;
    if (prev && Date.now() - prev.t < 30_000 && Math.hypot((fix.lon - prev.lon) * 53, (fix.lat - prev.lat) * 69) < (open.current.length ? 0.1 : 0.4)) return;
    placeAt.current = { lat: fix.lat, lon: fix.lon, t: Date.now() };
    void countyAtPoint(fix.lat, fix.lon, states).then(async (here) => {
      if (!here) return;
      const settled = open.current.filter((q) => (q.kind === "county" ? q.county === here.id : q.state === here.state));
      if (settled.length) {
        open.current = open.current.filter((q) => !settled.includes(q));
        setQuestions(open.current);
        announce(settled.map((q) => (q.kind === "county" ? `This is ${q.answer}.` : `State trivia: the answer was ${q.answer}.`)).join(" "), "highlights", true);
        // Ones a passenger tapped are on the board already.
        const rows = settled.filter((q) => !q.tapped).map(({ kind, key, q, answer }) => ({ kind, key, q: kind === "county" ? answer : q, answer }));
        if (rows.length)
          setTally((cur) => {
            const next = [...cur.filter((row) => !rows.some((r) => r.key === row.key)), ...rows];
            keepTally(next);
            return next;
          });
      }
      stateWas.current = here.state;
      if (games?.guess.some((round) => round.from && round.from !== here.state)) {
        try {
          const { settleStateLine } = await import("@/lib/boards");
          const { settled: rounds } = await settleStateLine({ data: { state: here.state } });
          if (rounds.length) {
            announce(`State line! That settles the round on ${rounds[0]}.`, "highlights", true);
            setGames((cur) => (cur ? { ...cur, guess: cur.guess.filter((round) => round.from === here.state) } : cur));
          }
        } catch {
          // Next fix.
        }
      }
    });
  }, [driving, any, fix, states, games]);

  // Coming up on a county line, or a state line: look ahead every half mile, and ask.
  useEffect(() => {
    if (!driving || !(games?.county || games?.trivia) || !fix || !states || questions.length || document.visibilityState !== "visible") return;
    const going = heading();
    if (going == null || (speedMph() ?? 0) < 15) return;
    const prev = countyAt.current;
    if (prev && Date.now() - prev.t < 20_000 && Math.hypot((fix.lon - prev.lon) * 53, (fix.lat - prev.lat) * 69) < 0.5) return;
    countyAt.current = { lat: fix.lat, lon: fix.lon, t: Date.now() };
    void countyAhead(fix.lat, fix.lon, going, states).then((hit: CountyQuestion | null) => {
      if (!hit || open.current.length) return;
      const next: Question[] = [];
      const say: string[] = [];
      const at = Date.now();
      if (games.county && !asked.current.has(hit.id)) {
        asked.current.add(hit.id);
        next.push({ kind: "county", key: `c:${hit.id}:${at}`, q: "Which county is next?", answer: hit.name, choices: hit.choices, at, county: hit.id, state: hit.state });
        say.push(`Name that county: ${orList(hit.choices)}?`);
      }
      const t = games.trivia && hit.state !== hit.from && !asked.current.has(hit.state) ? triviaFor(hit.state) : null;
      if (t) {
        asked.current.add(hit.state);
        next.push({ kind: "trivia", key: `t:${hit.state}:${at}`, q: t.q, answer: t.answer, choices: t.choices, at, county: hit.id, state: hit.state });
        say.push(`State trivia: ${t.q} ${orList(t.choices)}?`);
      }
      if (!next.length) return;
      setResult(null);
      open.current = next;
      setQuestions(next);
      announce(say.join(" "), "highlights", true);
    });
  }, [driving, games, fix, states, questions]);

  useEffect(() => {
    if (!questions.length) return;
    const timer = window.setTimeout(() => setQuestions((cur) => cur.filter((q) => !questions.some((was) => was.key === q.key))), MISS_AFTER);
    return () => window.clearTimeout(timer);
  }, [questions]);

  // The result shows for a few seconds.
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 5000);
    return () => window.clearTimeout(timer);
  }, [result]);

  /** A passenger's tap: on the board straight away. The line still says the answer. */
  function answer(choice: string) {
    const question = questions.find((q) => !q.tapped);
    if (!question) return;
    const right = choice === question.answer;
    setResult({ right, answer: question.answer });
    setQuestions((cur) => cur.map((q) => (q.key === question.key ? { ...q, tapped: true } : q)));
    void import("@/lib/boards")
      .then((mod) => mod.addGameResult({ data: { kind: question.kind, right, q: question.kind === "county" ? question.answer : question.q } }))
      .catch(() => undefined);
  }

  const forget = () => {
    keepTally([]);
    setTally([]);
  };
  return { games, questions, result, answer, tally, forget };
}

/** The question in the drive card: a line to read, and buttons only for a passenger. */
export function DriveQuiz({ games, questions, result, answer }: ReturnType<typeof useDriveGames>) {
  const passenger = useQuietDrive((s) => s.passenger);
  const moving = useQuietDrive((s) => s.moving);
  const question = questions.find((q) => !q.tapped);
  if (result) {
    return (
      <div className="flex items-center gap-3 border-t border-line px-4 py-2.5">
        {result.right ? <Check className="size-5 shrink-0" aria-hidden /> : <X className="size-5 shrink-0 text-muted" aria-hidden />}
        <span className="min-w-0 flex-1 truncate text-[15px]">{result.right ? `Right: ${result.answer}` : `It was ${result.answer}`}</span>
      </div>
    );
  }
  // Asked once a drive, and only while you're stopped.
  if (passenger == null && !moving && (games?.county || games?.trivia)) {
    return (
      <div className="border-t border-line px-4 py-2.5" data-testid="passenger-ask">
        <p className="text-sm text-muted">Who's holding the phone? A passenger gets buttons to answer with.</p>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => sayPassenger(true)} className="h-11 flex-1 rounded-lg border border-line text-sm active:bg-elevated">
            I'm a passenger
          </button>
          <button type="button" onClick={() => sayPassenger(false)} className="h-11 flex-1 rounded-lg border border-line text-sm active:bg-elevated">
            I'm driving
          </button>
        </div>
      </div>
    );
  }
  if (!question) return null;
  const name = question.kind === "county" ? "Name that county" : "State trivia";
  if (!passenger) {
    return (
      <div className="border-t border-line px-4 py-2" data-testid="drive-question">
        <p className="text-[10px] tracking-widest text-faint uppercase">{name}</p>
        <p className="truncate text-[15px]">{question.q}</p>
      </div>
    );
  }
  return (
    <div className="border-t border-line px-4 py-2.5" data-testid="drive-question">
      <p className="text-[10px] tracking-widest text-faint uppercase">{name}</p>
      <p className="mt-0.5 text-[15px] leading-snug">{question.q}</p>
      <div className="mt-2 grid gap-1.5">
        {question.choices.map((choice) => (
          <button key={choice} type="button" onClick={() => answer(choice)} className="min-h-11 rounded-lg border border-line px-3 py-1.5 text-left text-[15px] active:bg-elevated">
            {choice}
          </button>
        ))}
      </div>
    </div>
  );
}

/** After the drive: every question asked out loud, and who had it. */
export function WhoGotThese({ tally, games, me, onDone }: { tally: Asked[]; games: MyGames | null; me: string; onDone: () => void }) {
  const [got, setGot] = useState<Record<string, string[]>>({});
  const [people, setPeople] = useState(games);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (games) return;
    // Opened later (the app was closed before the drive ended): who's on the boards now.
    void import("@/lib/boards")
      .then((mod) => mod.myGames())
      .then(setPeople)
      .catch(() => undefined);
  }, [games]);
  const on = (kind: Asked["kind"]) => {
    const rows = people?.[kind]?.people ?? [];
    return rows.length ? [...rows].sort((a, b) => Number(b.id === me) - Number(a.id === me)) : [{ id: me, name: "You" }];
  };
  const toggle = (key: string, id: string) => setGot((cur) => ({ ...cur, [key]: cur[key]?.includes(id) ? cur[key].filter((x) => x !== id) : [...(cur[key] ?? []), id] }));
  return (
    <Sheet label="Who got these?" onClose={onDone} top>
      <div data-testid="who-got-these">
        <p className="text-sm text-muted">Asked out loud on your drive. Tap who had each one right.</p>
        <ul className="mt-3 max-h-[50dvh] divide-y divide-line overflow-y-auto">
          {tally.map((row) => (
            <li key={row.key} className="py-2.5">
              <p className="text-xs text-muted">{row.kind === "county" ? "Which county was next?" : row.q}</p>
              <p className="text-[15px]">{row.answer}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {on(row.kind).map((p) => {
                  const yes = got[row.key]?.includes(p.id) ?? false;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={yes}
                      onClick={() => toggle(row.key, p.id)}
                      className={"flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm " + (yes ? "bg-ink text-bg" : "border border-line text-muted")}
                    >
                      {yes ? <Check className="size-4" aria-hidden /> : null}
                      {p.id === me ? "Me" : p.name}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
        {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setNote(null);
            import("@/lib/boards")
              .then((mod) => mod.scoreDrive({ data: { rows: tally.map((row) => ({ kind: row.kind, q: row.q, got: got[row.key] ?? [] })) } }))
              .then(onDone)
              .catch(() => setNote("Couldn't save the scores. Try again in a moment."))
              .finally(() => setBusy(false));
          }}
          className="mt-3 h-12 w-full rounded-lg bg-ink text-[15px] text-bg disabled:opacity-60"
        >
          {busy ? "Saving…" : "Save scores"}
        </button>
      </div>
    </Sheet>
  );
}
