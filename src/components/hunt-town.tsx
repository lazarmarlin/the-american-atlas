/**
 * Basecamp → Town: Hollow Creek. Story (the running mystery, storylines.ts: chapters, your clues,
 * your theory) and People (the cast, cast.ts: who they are, their history, their posts).
 */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Squatchslist } from "@/components/hunt-squatchslist";
import { Glyph } from "@/components/glyph";
import { BottomSheet } from "@/components/sheet";
import { ScreenTabs, useScreens, goToScreen, type Screen } from "@/components/screen-tabs";
import { useNow } from "@/components/hunt-exchange";
import { CAST, castById, castGlyph, TOWN, type CastId, type Person } from "@/lib/cast";
import {
  ASK_ANYWHERE_MS,
  ASK_FEET,
  allClues,
  chapterAt,
  chaptersOut,
  currentStory,
  finaleAt,
  nextStory,
  storyOver,
  storyStartAt,
  theoriesOpen,
  type Chapter,
  type Clue,
  type Story,
} from "@/lib/storylines";
import { storyPosts, type Post } from "@/lib/critter";
import { useTrailCams } from "@/lib/trail-cams";
import type { MyStory } from "@/lib/story";
import type { HuntBag } from "@/lib/hunt";
import type { Supply } from "@/lib/hunt-supplies";
import { huntFix } from "@/lib/hunt-fix";
import { huntTile } from "@/lib/cryptids";
import { useLiveContent } from "@/lib/content-sync";
import { JOB_FEET, TOWN_PLACES, jobOf, rumorOf, type PlaceId, type TownPlace } from "@/lib/town-places";

const PAPER = "#f3ecdc";
const INK = "#1f1c17";

export type TownView = "story" | "places" | "list" | "people";
const TOWN_VIEWS: Screen<TownView>[] = [
  { id: "story", label: "Story", emoji: "📖" },
  { id: "places", label: "Places", emoji: "🏘️" },
  { id: "list", label: "Squatchslist", emoji: "🦶" },
  { id: "people", label: "People", emoji: "🧑‍🌾" },
];
export const openTown = (view: TownView, sub?: string) => goToScreen("town", view, sub);

const first = (p: Person) => (p.id === "halvorsen" ? "Dr. Halvorsen" : p.id === "pete" ? "Pete" : p.name.split(" ")[0]!);
const dayName = (ms: number) => new Date(ms).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
function untilText(ms: number) {
  const h = Math.max(0, Math.round(ms / 3_600_000));
  return h < 1 ? "within the hour" : h < 24 ? `in ${h} hour${h === 1 ? "" : "s"}` : `in ${Math.round(h / 24)} day${Math.round(h / 24) === 1 ? "" : "s"}`;
}

/** Your part in the story, from the server, with the server's clock. */
function useMyStory(story: Story | null) {
  const [mine, setMine] = useState<MyStory | null>(null);
  const [skew, setSkew] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const take = useCallback((v: MyStory) => {
    setMine(v);
    setSkew(v.now - Date.now());
  }, []);
  const reload = useCallback(async () => {
    if (!story) return;
    const { myStory } = await import("@/lib/story");
    take(await myStory({ data: { story: story.id } }));
  }, [story, take]);
  useEffect(() => {
    void reload().catch(() => {});
  }, [reload]);
  const act = async (fn: () => Promise<MyStory>) => {
    setNote(null);
    try {
      take(await fn());
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
    }
  };
  return { mine, skew, note, setNote, reload, act };
}

/** What asking needs from the hunt: your bag, the place you're nearest, and a way to refresh the bag. */
type TownCtx = { bag: HuntBag | null; nearest: { sup: Supply; feet: number } | null; onBag?: (bag: HuntBag) => void };
const Town = createContext<TownCtx>({ bag: null, nearest: null });

/** Whether the bag has what someone wants ("ing:sugar", "gear:newspaper"). */
function hasItem(bag: HuntBag | null, item: string) {
  if (!bag) return false;
  const [kind, name] = item.split(":") as [string, string];
  if (kind === "ing") return (bag.ingredients[name as keyof HuntBag["ingredients"]] ?? 0) > 0;
  if (kind === "gear") return (bag.gear[name as keyof HuntBag["gear"]] ?? 0) > 0;
  return false;
}

/**
 * Asking someone about the story: go to their kind of place near you (after two days, anywhere) and
 * bring what they want from your bag. What's needed, what you've got, and the button.
 */
function AskCard({ story, clue, now, s, onPerson, tight = false }: { story: Story; clue: Clue; now: number; s: ReturnType<typeof useMyStory>; onPerson?: (id: CastId) => void; tight?: boolean }) {
  const { bag, nearest, onBag } = useContext(Town);
  if (clue.how.by !== "ask") return null;
  const p = castById.get(clue.how.who)!;
  const ch = story.chapters.find((c) => c.clues.includes(clue))!;
  const anywhere = now >= chapterAt(story, ch) + ASK_ANYWHERE_MS;
  const here = nearest && p.ask.at.includes(nearest.sup[1]) && nearest.feet <= ASK_FEET ? nearest.sup : null;
  const got = hasItem(bag, p.ask.wants);
  const ask = () =>
    void s.act(async () => {
      const fix = huntFix(5 * 60_000);
      const where = fix ? { lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy ?? 0, tile: huntTile(fix.lat, fix.lon) } : {};
      const v = await (await import("@/lib/story")).findClue({ data: { story: story.id, clue: clue.id, ...where } });
      // They kept what you brought: the bag as it is now.
      void import("@/lib/hunt").then(({ huntBag }) => huntBag().then((b) => onBag?.(b))).catch(() => {});
      return v;
    });
  return (
    <div className={tight ? "mt-2 rounded-lg bg-elevated p-2.5 text-xs" : "rounded-lg p-2.5 text-xs"} style={tight ? undefined : { background: `${INK}0d` }}>
      <div className="flex items-center gap-2">
        {onPerson ? (
          <button type="button" onClick={() => onPerson(p.id)} aria-label={`About ${p.name}`} className="shrink-0">
            <Portrait p={p} size={34} />
          </button>
        ) : null}
        <div className="min-w-0 flex-1 leading-snug">
          <p>
            <span aria-hidden>{anywhere ? "🗣️" : here ? "📍" : "🧭"}</span>{" "}
            {anywhere ? <>Word's got around: ask {first(p)} from anywhere.</> : here ? <>{first(p)}'s here, at {here[2] || "this place"}.</> : <>Find {first(p)} at {p.ask.atWords}.</>}
          </p>
          <p className="mt-0.5">
            <span aria-hidden>{got ? "✅" : "🎒"}</span> {got ? `You've got ${p.ask.wantsWords} to bring.` : `Bring ${p.ask.wantsWords}.`}
          </p>
        </div>
      </div>
      <button type="button" onClick={ask} className="mt-2 h-10 w-full rounded-full text-sm font-semibold disabled:opacity-60" style={{ background: tight ? "var(--color-accent)" : INK, color: tight ? "var(--color-accent-ink)" : PAPER }}>
        Ask {first(p)} about it
      </button>
    </div>
  );
}

export function TownTab({ bag = null, nearest = null, onBag, only }: Partial<TownCtx> & { /** Hollow Creek: just this screen, no tabs. */ only?: TownView }) {
  const screens = useScreens<TownView>("town", TOWN_VIEWS, {});
  const pick = screens.pick;
  const view = only ?? screens.view;
  // A live story (content.ts) can arrive while this is open.
  useLiveContent((s) => s.v);
  const realNow = useNow(30_000);
  const story = currentStory(realNow) ?? nextStory(realNow);
  const s = useMyStory(story && storyStartAt(story) <= realNow ? story : null);
  const now = realNow + s.skew;
  const [person, setPerson] = useState<CastId | null>(null);
  return (
    <Town.Provider value={{ bag, nearest, onBag }}>
      {only ? null : <ScreenTabs label="Town" screens={TOWN_VIEWS} view={view} onPick={pick} onSub={() => {}} />}
      <section className={(only ? "" : "mt-3 ") + "grid gap-3"}>
        {view === "story" ? <StoryView story={story} now={now} s={s} onPerson={setPerson} /> : view === "places" ? <PlacesView story={story} now={now} onPerson={setPerson} /> : view === "list" ? <Squatchslist /> : <PeopleView onPerson={setPerson} />}
      </section>
      {person ? <PersonSheet id={person} story={story} now={now} s={s} onPerson={setPerson} onClose={() => setPerson(null)} /> : null}
    </Town.Provider>
  );
}

// --- Story

function StoryView({ story, now, s, onPerson }: { story: Story | null; now: number; s: ReturnType<typeof useMyStory>; onPerson: (id: CastId) => void }) {
  if (!story || storyStartAt(story) > now) {
    return (
      <div className="rounded-card border border-line bg-surface p-4 text-sm">
        <p className="font-serif text-xl">Quiet in {TOWN}</p>
        <p className="mt-1 text-muted">{story ? `The next story, "${story.title}," starts ${dayName(storyStartAt(story))}.` : "Nothing's going on right now. The next story is being written."}</p>
      </div>
    );
  }
  const out = chaptersOut(story, now);
  const next = story.chapters.find((c) => chapterAt(story, c) > now);
  const over = storyOver(story, now);
  const mine = s.mine;
  return (
    <>
      <div className="rounded-card border border-line bg-surface p-4">
        <p className="text-xs tracking-widest text-faint uppercase">{TOWN} · {over ? "The story's over" : `Chapter ${out.length} of ${story.chapters.length}`}</p>
        <h3 className="mt-1 font-serif text-2xl leading-tight">{story.title}</h3>
        <p className="mt-1 text-sm text-muted">{story.blurb}</p>
        {next ? <p className="mt-2 text-xs text-muted">Next chapter, "{next.title}," {untilText(chapterAt(story, next) - now)}.</p> : null}
        {over && !nextStory(now) ? <p className="mt-2 text-xs text-muted">The next story is being written. Your trophy shelf is waiting.</p> : null}
        {over && nextStory(now) ? <p className="mt-2 text-xs text-muted">Next: "{nextStory(now)!.title}," from {dayName(storyStartAt(nextStory(now)!))}.</p> : null}
      </div>
      {s.note ? <p className="rounded-xl bg-elevated px-3 py-2 text-sm">{s.note}</p> : null}
      {over ? <Ending story={story} s={s} /> : null}
      <ClueBoard story={story} now={now} s={s} onPerson={onPerson} />
      <Theories story={story} now={now} s={s} />
      <div>
        <p className="mb-2 px-1 text-xs tracking-widest text-faint uppercase">The Hollow Creek Courier</p>
        <div className="grid gap-3">
          {[...out].reverse().map((ch, i) => (
            <Clipping key={ch.day} story={story} ch={ch} open={i === 0} found={mine?.clues ?? []} onPerson={onPerson} now={now} s={s} over={over} />
          ))}
        </div>
      </div>
    </>
  );
}

function Clipping({ story, ch, open: startOpen, found, onPerson, now, s, over }: { story: Story; ch: Chapter; open: boolean; found: string[]; onPerson: (id: CastId) => void; now: number; s: ReturnType<typeof useMyStory>; over: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const asks = over ? [] : ch.clues.filter((k) => k.how.by === "ask" && !found.includes(k.id));
  const n = story.chapters.indexOf(ch) + 1;
  return (
    <article className="overflow-hidden rounded-card border border-line" style={{ background: PAPER, color: INK }} aria-label={`Chapter ${n}: ${ch.title}`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full px-4 pt-3 pb-3 text-left">
        <p className="text-[12px] tracking-widest uppercase" style={{ color: `${INK}99` }}>
          Chapter {n} · {dayName(chapterAt(story, ch))}
        </p>
        <p className="mt-1 font-serif text-[22px] leading-tight font-bold">{ch.headline}</p>
      </button>
      {open ? (
        <div className="px-4 pb-4">
          <p className="font-serif text-[15px] leading-relaxed">{ch.clipping}</p>
          {asks.length ? (
            <div className="mt-3 border-t pt-3" style={{ borderColor: `${INK}33` }}>
              <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: `${INK}aa` }}>Ask around</p>
              <div className="mt-2 grid gap-2">
                {asks.map((k) => (
                  <AskCard key={k.id} story={story} clue={k} now={now} s={s} onPerson={onPerson} />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function howText(k: Clue) {
  if (k.how.by === "ask") {
    const p = castById.get(k.how.who)!;
    return `${first(p)} knows something.`;
  }
  if (k.how.by === "night") return "Go out and catch something after dark.";
  if (k.how.by === "cam") return "Put out a trail cam.";
  return "It's in the paper.";
}

function ClueBoard({ story, now, s, onPerson }: { story: Story; now: number; s: ReturnType<typeof useMyStory>; onPerson: (id: CastId) => void }) {
  const cams = useTrailCams();
  const found = s.mine?.clues ?? [];
  const all = allClues(story);
  const outIds = new Set(chaptersOut(story, now).flatMap((c) => c.clues.map((k) => k.id)));
  const over = storyOver(story, now);
  const camOut = (cams?.cams ?? []).some((c) => c.at >= storyStartAt(story) && c.at <= now);
  const later = all.filter((k) => !outIds.has(k.id)).length;
  return (
    <div>
      <p className="mb-2 flex items-baseline justify-between px-1 text-xs tracking-widest text-faint uppercase">
        <span>Your clues</span>
        <span>
          {found.length} of {all.length}
        </span>
      </p>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface" aria-label="Your clues">
        {all
          .filter((k) => outIds.has(k.id))
          .map((k) => {
            const got = found.includes(k.id);
            const who = k.how.by === "ask" ? castById.get(k.how.who)! : null;
            return (
              <li key={k.id} className="flex gap-3 p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-elevated text-base" aria-hidden>
                  {got ? "📌" : "❔"}
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{got ? k.title : "A clue you haven't found"}</p>
                  <p className={got ? "mt-0.5 text-[13px] leading-snug" : "mt-0.5 text-xs text-muted"}>{got ? k.text : over ? "The story's over. This one got away." : howText(k)}</p>
                  {!got && !over && who ? <AskCard story={story} clue={k} now={now} s={s} onPerson={onPerson} tight /> : null}
                  {!got && !over && k.how.by === "cam" && camOut ? (
                    <button type="button" onClick={() => void s.act(async () => (await import("@/lib/story")).findClue({ data: { story: story.id, clue: k.id } }))} className="mt-2 h-9 rounded-full bg-accent px-3 text-xs font-semibold text-accent-ink">
                      Check your trail cam
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        {later && !over ? <li className="p-3 text-xs text-muted">{later} more clue{later === 1 ? "" : "s"} to come in later chapters.</li> : null}
      </ul>
    </div>
  );
}

function Theories({ story, now, s }: { story: Story; now: number; s: ReturnType<typeof useMyStory> }) {
  const opensAt = story.chapters.find((c) => c.theories);
  const open = theoriesOpen(story, now);
  const over = storyOver(story, now);
  const mine = s.mine?.theory ?? null;
  return (
    <div>
      <p className="mb-2 px-1 text-xs tracking-widest text-faint uppercase">Your theory</p>
      <div className="rounded-card border border-line bg-surface p-3">
        {!open && !over && opensAt ? <p className="text-sm text-muted">Theories open with chapter {story.chapters.indexOf(opensAt) + 1}, {dayName(chapterAt(story, opensAt))}. Keep collecting clues.</p> : null}
        {open ? <p className="mb-2 text-sm text-muted">What's really going on? You can change your mind until the last chapter comes out {dayName(finaleAt(story))}. Get it right for a trophy and ${story.reward} (${story.reward + story.allClues} with every clue).</p> : null}
        {open || over ? (
          <div role="radiogroup" aria-label="Your theory" className="grid gap-2">
            {story.theories.map((t) => {
              const on = mine === t.id;
              const answer = over && t.id === story.answer;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!open}
                  onClick={() => void s.act(async () => (await import("@/lib/story")).pickTheory({ data: { story: story.id, theory: t.id } }))}
                  className={"rounded-xl border p-3 text-left text-sm " + (on ? "border-accent bg-accent/10" : "border-line") + (answer ? " ring-2 ring-[#4caf6e]" : "")}
                >
                  <span className="flex items-center gap-2 font-semibold">
                    {t.label}
                    {answer ? <span className="rounded bg-[#4caf6e]/15 px-1.5 text-[12px] text-[#4caf6e]">What happened</span> : null}
                    {on ? <span className="ml-auto text-[12px] text-accent">Your pick</span> : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">{t.line}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        {over && !mine ? <p className="mt-2 text-sm text-muted">You didn't pick a theory this time.</p> : null}
      </div>
    </div>
  );
}

function Ending({ story, s }: { story: Story; s: ReturnType<typeof useMyStory> }) {
  const r = s.mine?.result;
  if (!r) return null;
  return (
    <div className={"rounded-card border p-4 text-sm " + (r.right ? "border-[#4caf6e] bg-[#4caf6e]/10" : "border-line bg-surface")}>
      <p className="font-serif text-xl">{r.right ? "Case closed. You were right." : "Case closed."}</p>
      <p className="mt-1">{r.right ? story.ending.right : story.ending.wrong}</p>
      {r.right && !s.mine?.paid ? (
        <button
          type="button"
          onClick={() =>
            void s.act(async () => {
              const v = await (await import("@/lib/story")).claimStory({ data: { story: story.id } });
              void import("@/lib/hunt-wallet").then(({ loadWallet }) => loadWallet());
              void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
              return v;
            })
          }
          className="mt-3 h-11 w-full rounded-lg bg-accent text-sm font-semibold text-accent-ink"
        >
          Collect: the trophy and ${r.reward}
        </button>
      ) : null}
      {r.right && s.mine?.paid ? <p className="mt-2 text-xs text-muted">Collected: ${r.reward}{r.allClues ? " (every clue: bonus included)" : ""} and the trophy, in your station.</p> : null}
    </div>
  );
}

// --- People

function Portrait({ p, size }: { p: Person; size: number }) {
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-elevated" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      <Glyph name={castGlyph(p.id)} emoji={p.emoji} size={size} className="rounded-full object-cover" alt={p.name} paper />
    </span>
  );
}

// --- Places

function PlacesView({ story, now, onPerson }: { story: Story | null; now: number; onPerson: (id: CastId) => void }) {
  const [done, setDone] = useState<PlaceId[] | null>(null);
  const [said, setSaid] = useState<Partial<Record<PlaceId, string>>>({});
  const [note, setNote] = useState<Partial<Record<PlaceId, string>>>({});
  const [busy, setBusy] = useState<PlaceId | null>(null);
  const { onBag } = useContext(Town);
  useEffect(() => {
    void import("@/lib/town-jobs")
      .then(({ myTownJobs }) => myTownJobs())
      .then((r) => setDone(r.done))
      .catch(() => setDone([]));
  }, []);
  // What the townsfolk said in the latest chapter, for the regulars to be talking about.
  const latest = story && storyStartAt(story) <= now && !storyOver(story, now) ? chaptersOut(story, now).at(-1) ?? null : null;
  const work = (place: TownPlace) => {
    setBusy(place.id);
    setNote((n) => ({ ...n, [place.id]: undefined }));
    const fix = huntFix(5 * 60_000);
    const where = fix ? { lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy ?? 0, tile: huntTile(fix.lat, fix.lon) } : {};
    void import("@/lib/town-jobs")
      .then(({ doTownJob }) => doTownJob({ data: { place: place.id, ...where } }))
      .then((r) => {
        setDone((d) => [...(d ?? []), place.id]);
        setSaid((x) => ({ ...x, [place.id]: `${r.thanks} (+$${r.pay})` }));
        void import("@/lib/hunt").then(({ huntBag }) => huntBag().then((b) => onBag?.(b))).catch(() => {});
      })
      .catch((e) => setNote((n) => ({ ...n, [place.id]: e instanceof Error ? e.message : "That didn't work." })))
      .finally(() => setBusy(null));
  };
  return (
    <div className="grid gap-3">
      <p className="px-1 text-sm text-muted">Where {TOWN} spends its day. Who's there, what they're saying, and a job a day at each for a few dollars.</p>
      {TOWN_PLACES.map((place) => (
        <PlaceCard
          key={place.id}
          place={place}
          now={now}
          latest={latest ? latest.posts.find((p) => p.who !== "chip" && place.regulars.some((r) => r.who === p.who)) ?? null : null}
          headline={latest?.headline ?? null}
          done={done == null ? null : done.includes(place.id)}
          said={said[place.id] ?? null}
          note={note[place.id] ?? null}
          busy={busy === place.id}
          onWork={() => work(place)}
          onPerson={onPerson}
        />
      ))}
    </div>
  );
}

function PlaceCard({
  place,
  now,
  latest,
  headline,
  done,
  said,
  note,
  busy,
  onWork,
  onPerson,
}: {
  place: TownPlace;
  now: number;
  latest: { who: string; text: string } | null;
  headline: string | null;
  done: boolean | null;
  said: string | null;
  note: string | null;
  busy: boolean;
  onWork: () => void;
  onPerson: (id: CastId) => void;
}) {
  const { bag, nearest } = useContext(Town);
  const rumor = rumorOf(place, now);
  const talker = castById.get((latest?.who as CastId | undefined) ?? rumor.who)!;
  const job = jobOf(place, now);
  const boss = castById.get(job.who)!;
  const here = place.at && nearest && place.at.includes(nearest.sup[1]) && nearest.feet <= JOB_FEET ? nearest.sup : null;
  const atOk = !place.at || !!here;
  const got = hasItem(bag, job.wants);
  return (
    <article className="overflow-hidden rounded-card border border-line bg-surface" aria-label={place.name}>
      <div className="p-3">
        <div className="flex items-center gap-2">
          <span className="text-2xl" aria-hidden>
            <Glyph name={`place-${place.id}`} emoji={place.emoji} size={44} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-serif text-lg leading-tight">{place.name}</h3>
            <p className="text-xs text-muted">{place.hours}</p>
          </div>
        </div>
        <p className="mt-2 text-sm leading-snug">{place.blurb}</p>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Regulars</p>
        <ul className="mt-1 flex gap-2 overflow-x-auto pb-1" aria-label={`Regulars at ${place.name}`}>
          {place.regulars.map((r) => {
            const p = castById.get(r.who)!;
            return (
              <li key={r.who} className="w-20 shrink-0">
                <button type="button" onClick={() => onPerson(p.id)} className="flex w-full flex-col items-center text-center" aria-label={`${p.name}: ${r.where}`}>
                  <Portrait p={p} size={44} />
                  <span className="mt-1 text-xs font-semibold leading-tight">{first(p)}</span>
                  <span className="text-[12px] leading-tight text-muted">{r.where}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex gap-2 rounded-lg bg-elevated p-2.5 text-sm" aria-label="Overheard">
          <button type="button" onClick={() => onPerson(talker.id)} aria-label={`About ${talker.name}`} className="shrink-0 self-start">
            <Portrait p={talker} size={34} />
          </button>
          <div className="min-w-0 leading-snug">
            <p className="text-xs font-semibold text-muted">Overheard today{latest && headline ? ", about this morning's Courier" : ""}</p>
            <p className="mt-0.5">
              “{latest?.text ?? rumor.text}” <span className="text-muted">— {first(talker)}</span>
            </p>
          </div>
        </div>
      </div>
      <div className="border-t border-line bg-elevated/50 p-3 text-sm" aria-label={`Today's job at ${place.name}`}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Today's job</p>
          <p className="text-xs font-semibold">${job.pay}</p>
        </div>
        <div className="mt-1 flex gap-2">
          <button type="button" onClick={() => onPerson(boss.id)} aria-label={`About ${boss.name}`} className="shrink-0 self-start">
            <Portrait p={boss} size={34} />
          </button>
          <p className="min-w-0 leading-snug">
            “{job.text}” <span className="text-muted">— {first(boss)}</span>
          </p>
        </div>
        {done ? (
          <p className="mt-2 rounded-lg bg-surface p-2 text-xs" role="status">
            ✅ {said ?? "Done for today. There'll be another job tomorrow."}
          </p>
        ) : (
          <>
            <div className="mt-2 text-xs leading-snug">
              <p>
                <span aria-hidden>{atOk ? "📍" : "🧭"}</span> {!place.at ? `Do it from ${place.atWords}.` : here ? `You're at ${here[2] || "the right kind of place"}.` : `Go to ${place.atWords} near you.`}
              </p>
              <p className="mt-0.5">
                <span aria-hidden>{got ? "✅" : "🎒"}</span> {got ? `You've got ${job.wantsWords}.` : `Bring ${job.wantsWords}.`}
              </p>
            </div>
            {note ? (
              <p className="mt-2 rounded-lg bg-surface px-2 py-1.5 text-xs" role="alert">
                {note}
              </p>
            ) : null}
            <button type="button" onClick={onWork} disabled={busy || done == null} className="mt-2 h-10 w-full rounded-full bg-accent text-sm font-semibold text-accent-ink disabled:opacity-60">
              {busy ? "…" : `Help ${first(boss)} out`}
            </button>
          </>
        )}
      </div>
    </article>
  );
}

function PeopleView({ onPerson }: { onPerson: (id: CastId) => void }) {
  return (
    <div>
      <p className="mb-2 px-1 text-sm text-muted">The people of {TOWN}. You'll see them on Critter, in the paper and in every story.</p>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface" aria-label="People">
        {CAST.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPerson(p.id)} className="flex w-full items-center gap-3 p-3 text-left">
              <Portrait p={p} size={48} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{p.name}</span>
                <span className="block truncate text-xs text-muted">{p.role}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PersonSheet({ id, story, now, s, onPerson, onClose }: { id: CastId; story: Story | null; now: number; s: ReturnType<typeof useMyStory>; onPerson: (id: CastId) => void; onClose: () => void }) {
  const p = castById.get(id)!;
  const live = story && storyStartAt(story) <= now && !storyOver(story, now) ? story : null;
  const askable = live ? chaptersOut(live, now).flatMap((c) => c.clues).filter((k) => k.how.by === "ask" && k.how.who === id) : [];
  const theirs: Post[] = storyPosts(now - 30 * 86_400_000, now)
    .filter((post) => post.who.handle.toLowerCase() === p.handle.toLowerCase())
    .sort((a, b) => b.at - a.at)
    .slice(0, 4);
  return (
    <BottomSheet title={p.name} tall onClose={onClose}>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-6">
        <div className="flex items-center gap-3">
          <Portrait p={p} size={72} />
          <div className="min-w-0">
            <p className="font-semibold">{p.role}</p>
            <p className="text-xs text-muted">@{p.handle} on Critter</p>
            <p className="mt-1 text-xs text-muted">📍 {p.haunt}</p>
          </div>
        </div>
        <p className="mt-3 font-serif text-[17px] leading-snug italic">"{p.quote}"</p>
        <p className="mt-3 text-sm leading-relaxed">{p.bio}</p>
        <p className="mt-3 rounded-lg bg-elevated px-3 py-2 text-xs leading-snug">
          <b>Finding {first(p)}:</b> {p.ask.atWords} near you. {p.ask.line}
        </p>
        {askable.length ? (
          <div className="mt-4 rounded-xl border border-accent p-3">
            <p className="text-xs font-semibold tracking-wide text-accent uppercase">{live!.title}</p>
            {askable.map((k) =>
              s.mine?.clues.includes(k.id) ? (
                <p key={k.id} className="mt-1.5 text-sm">
                  📌 {k.text}
                </p>
              ) : (
                <AskCard key={k.id} story={live!} clue={k} now={now} s={s} tight />
              ),
            )}
            {s.note ? <p className="mt-2 text-xs text-muted">{s.note}</p> : null}
          </div>
        ) : null}
        <p className="mt-5 text-xs tracking-widest text-faint uppercase">Around town</p>
        <ul className="mt-1.5 grid gap-1.5 text-sm">
          {p.history.map((h) => (
            <li key={h} className="flex gap-2">
              <span aria-hidden>·</span>
              <span>{h}</span>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-xs tracking-widest text-faint uppercase">People</p>
        <ul className="mt-1.5 grid gap-2">
          {p.ties.map((t) => {
            const o = castById.get(t.who)!;
            return (
              <li key={t.who}>
                <button type="button" onClick={() => onPerson(o.id)} className="flex w-full items-center gap-2.5 text-left">
                  <Portrait p={o} size={32} />
                  <span className="min-w-0 text-sm">
                    <span className="font-semibold">{o.name}</span>
                    <span className="block text-xs text-muted">{t.how}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {theirs.length ? (
          <>
            <p className="mt-5 text-xs tracking-widest text-faint uppercase">Lately on Critter</p>
            <ul className="mt-1.5 grid gap-2">
              {theirs.map((post) => (
                <li key={post.id} className="rounded-lg bg-elevated px-3 py-2 text-sm">
                  {post.text}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </BottomSheet>
  );
}
