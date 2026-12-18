/**
 * "Not sure where to go?" on a Trip plan: how long you've got, what you're into, and it suggests
 * destinations within reach full of places you haven't been, leaning on what you've been to before
 * (trip-ideas.ts). The AI is optional: with it on, it picks the best fits and says why
 * (trip-ideas-ai.ts); off, the list is the app's own. Picking one adds its places as stops.
 */
import { useMemo, useState } from "react";
import { Compass, MapPin, Sparkles, X } from "lucide-react";
import type { BoardApi } from "@/components/board-kinds";
import { Card, Pill } from "@/components/board-kinds";
import { LocateButton, useFix } from "@/components/board-place-list";
import { usePlaceOpen } from "@/lib/place-open";
import { minutesWords, type PoolPlace } from "@/lib/board-places";
import { INTERESTS, TRIP_LENGTHS, lengthForDays, tripIdeas, type InterestId, type TripIdea, type TripLengthId } from "@/lib/trip-ideas";

const AI_PREF = "atlas-trip-ideas-ai";
const readAiPref = () => {
  try {
    return localStorage.getItem(AI_PREF) === "1";
  } catch {
    return false;
  }
};

type Shown = TripIdea & { aiWhy?: string };

export function TripIdeas({ api, days }: { api: BoardApi; days: number | null }) {
  const [open, setOpen] = useState(false);
  const [length, setLength] = useState<TripLengthId>(() => lengthForDays(days));
  const [interests, setInterests] = useState<InterestId[]>([]);
  const [note, setNote] = useState("");
  const [useAi, setUseAi] = useState(readAiPref);
  const [busy, setBusy] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<Shown[] | null>(null);
  const [aiCount, setAiCount] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const where = useFix();
  const placeOpen = usePlaceOpen();
  const visited = placeOpen?.visited ?? new Set<string>();
  const history = useMemo(() => placeOpen?.history ?? { states: new Set<string>(), kinds: new Map<string, number>() }, [placeOpen?.history]);

  const toggle = (id: InterestId) => setInterests((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const setAi = (on: boolean) => {
    setUseAi(on);
    try {
      localStorage.setItem(AI_PREF, on ? "1" : "0");
    } catch {
      /* fine */
    }
  };

  async function find() {
    if (!where.fix) return;
    setProblem(null);
    setIdeas(null);
    setAiCount(0);
    setBusy("Looking for places you haven't been…");
    try {
      const { loadKinds } = await import("@/lib/board-places");
      const { IDEA_KINDS, cryptidHaunts } = await import("@/lib/trip-ideas");
      const { usPlaces } = await import("@/lib/atlas-model");
      const picked = INTERESTS.filter((i) => interests.includes(i.id));
      const kinds = picked.length ? [...new Set(picked.flatMap((i) => i.kinds as readonly string[]))].filter((k) => k !== "cryptid") : IDEA_KINDS;
      const [pool, haunts, townRows] = await Promise.all([
        loadKinds(kinds),
        !picked.length || interests.includes("cryptids") ? cryptidHaunts() : Promise.resolve([] as PoolPlace[]),
        usPlaces("town"),
      ]);
      const towns: PoolPlace[] = townRows.filter((t) => t.lat != null && t.lon != null).map((t) => ({ id: t.id, name: t.name, category: "town", state: t.state, lat: t.lat!, lon: t.lon!, pts: t.pts || 0 }));
      const found: Shown[] = tripIdeas({ from: where.fix, length, interests, pool: [...pool, ...haunts], towns, visited, history, count: useAi ? 8 : 6 });
      if (!found.length) {
        setIdeas([]);
        return;
      }
      if (!useAi) {
        setIdeas(found);
        return;
      }
      setIdeas(found);
      setBusy("Asking the AI which fit you best…");
      try {
        const { pickTripIdeas } = await import("@/lib/trip-ideas-ai");
        const favs = [...history.kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${n} ${k}`);
        const { picks } = await pickTripIdeas({
          data: {
            length: TRIP_LENGTHS.find((l) => l.id === length)!.label,
            from: "",
            interests: picked.map((i) => i.label),
            note,
            history: history.states.size ? `${history.states.size} states (${[...history.states].slice(0, 20).join(", ")}); most visited kinds: ${favs.join(", ")}` : "",
            ideas: found.map((i) => ({ id: i.id, name: i.name, driveMin: i.driveMin, places: i.places.map((p) => p.name), why: i.why })),
          },
        });
        const byId = new Map(found.map((i) => [i.id, i]));
        const first = picks.map((p) => ({ ...byId.get(p.id)!, aiWhy: p.why }));
        setIdeas([...first, ...found.filter((i) => !picks.some((p) => p.id === i.id))]);
        setAiCount(first.length);
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "The AI couldn't pick. The list below still works.");
      }
    } catch {
      setProblem("Couldn't load places. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  function addToTrip(idea: Shown) {
    for (const p of idea.places.slice(0, 5)) {
      api.add(p.name, { place: { id: p.id, name: p.name, state: p.state, lat: p.lat, lon: p.lon, category: p.category }, note: "" });
    }
    setAdded((a) => [...a, idea.id]);
  }

  if (!api.canEdit) return null;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl border border-dashed border-line bg-surface px-4 py-3 text-left" data-testid="trip-ideas-open">
        <Compass className="size-5 shrink-0 text-accent" />
        <span className="min-w-0">
          <span className="block font-medium">Not sure where to go?</span>
          <span className="block text-sm text-muted">Say how long you've got and what you're into, and get places you haven't been.</span>
        </span>
      </button>
    );

  return (
    <section className="mt-4" data-testid="trip-ideas">
      <Card>
        <div className="flex items-start justify-between gap-2">
          <p className="font-serif text-xl leading-tight">Where to?</p>
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="-mt-1 -mr-1 grid size-9 place-items-center rounded-full text-muted">
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-3 text-xs font-semibold tracking-wide text-muted uppercase">How long</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="How long">
          {TRIP_LENGTHS.map((l) => (
            <Pill key={l.id} on={length === l.id} onClick={() => setLength(l.id)}>
              {l.label}
            </Pill>
          ))}
        </div>
        <p className="mt-3 text-xs font-semibold tracking-wide text-muted uppercase">What you're into</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="What you're into">
          {INTERESTS.map((i) => (
            <Pill key={i.id} on={interests.includes(i.id)} onClick={() => toggle(i.id)}>
              <span aria-hidden="true">{i.emoji}</span> {i.label}
            </Pill>
          ))}
        </div>
        <p className="mt-1 text-xs text-faint">{interests.length ? "" : "Pick a few, or none for a bit of everything."}</p>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-bg px-3 py-2.5">
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <Sparkles className="size-4 text-accent" /> Let the AI pick
            </span>
            <span className="block text-xs text-muted">It picks the best fits and says why. Off, you get the app's own list.</span>
          </span>
          <input type="checkbox" checked={useAi} onChange={(e) => setAi(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-accent)]" data-testid="trip-ideas-ai" />
        </label>
        {useAi ? (
          <input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 200))}
            placeholder="Anything else? (quiet towns, good hikes, no big cities…)"
            aria-label="Anything else the AI should know"
            className="mt-2 h-11 w-full rounded-xl border border-line bg-bg px-3 text-base outline-none placeholder:text-faint"
            data-testid="trip-ideas-note"
          />
        ) : null}
        <LocateButton {...where} words="Start from where I am" />
        <button
          type="button"
          onClick={() => void find()}
          disabled={!where.fix || !!busy}
          className="mt-3 h-11 w-full rounded-full bg-accent font-semibold text-white disabled:opacity-50"
          data-testid="trip-ideas-go"
        >
          {busy ?? (where.fix ? "Find places" : "Where are you starting from?")}
        </button>
        {problem ? <p className="mt-2 text-sm text-[#b4532a]">{problem}</p> : null}
      </Card>

      {ideas && !ideas.length ? <p className="mx-4 mt-4 text-sm text-muted">Nothing new in reach for that. Try longer, or more things you're into.</p> : null}
      {ideas?.length ? (
        <ul className="mx-4 mt-3 grid gap-2.5" aria-label="Places you could go" data-testid="trip-ideas-list">
          {ideas.map((idea, n) => (
            <li key={idea.id}>
              {aiCount && n === aiCount ? <p className="mt-2 mb-2 text-xs font-semibold tracking-wide text-muted uppercase">More ideas</p> : null}
              <div className="rounded-2xl border border-line bg-surface p-4" data-testid="trip-idea">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-serif text-lg leading-tight">{idea.name}</p>
                  <span className="shrink-0 text-xs text-muted">about {minutesWords(idea.driveMin)} away</span>
                </div>
                {idea.aiWhy ? (
                  <p className="mt-1.5 flex gap-1.5 text-sm" data-testid="trip-idea-ai">
                    <Sparkles className="mt-0.5 size-3.5 shrink-0 text-accent" aria-label="The AI's pick" />
                    <span>{idea.aiWhy}</span>
                  </p>
                ) : null}
                <ul className="mt-1.5 space-y-0.5 text-sm text-muted">
                  {idea.why.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {idea.places.slice(0, 4).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => placeOpen?.open({ id: p.id, name: p.name, category: p.category, state: p.state, lat: p.lat, lon: p.lon, points: p.pts })}
                      className="flex max-w-full items-center gap-1 rounded-full bg-bg px-2.5 py-1 text-xs"
                    >
                      <MapPin className="size-3 shrink-0" />
                      <span className="truncate">{p.name}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => addToTrip(idea)}
                  disabled={added.includes(idea.id)}
                  className="mt-3 h-10 rounded-full border border-line px-4 text-sm font-medium disabled:opacity-60"
                  data-testid="trip-idea-add"
                >
                  {added.includes(idea.id) ? "Added to the trip" : `Add ${Math.min(5, idea.places.length)} stops to the trip`}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
