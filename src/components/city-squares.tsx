/**
 * City squares on a board: picking the city, size and mode, then the card
 * (the city's squares drawn as a little map), how it's going, and skips.
 * The rules are in src/lib/city-grid.ts; the server side in
 * src/lib/city-squares.ts. Tracking fills the squares in (squares-tracker.ts).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Map as MapIcon, Pause, Play, Search, Trophy } from "lucide-react";
import {
  MAX_SQUARES,
  SQUARE_SIZES,
  TRAVEL_MODES,
  type TravelMode,
  biggestBlock,
  biggestPatch,
  CORNER_NAMES,
  cornerSquares,
  sideOf,
  neighbors,
  POCKET_MAX,
  POCKET_MAX_HARD,
  squareCenter,
  gridFor,
  inGrid,
  maskFromText,
  maskToText,
  pockets,
  squareAt,
  squareMiles,
  squareRing,
  unpackSquares,
  type Grid,
} from "@/lib/city-grid";
import { cancelCapture, finishCapture, loadSpots, pauseSquares, playCard, setCardRate as setCardRateFn, setupSquares, skipSquare, squaresState, startCapture, swapCard, type SquaresMode, type SquaresPlace, type SquaresState } from "@/lib/city-squares";
import { CAPTURE_MS, startSquares, type ChainLayout } from "@/lib/square-chain";
import { headingTo, nearestGap } from "@/lib/square-legs";
import { askForVoice } from "@/components/voice-ask";
import { cardFinished, setSquaresOnMap, squaresChanged, useSquaresOnMap } from "@/lib/squares-map";
import { refreshSquareGames } from "@/lib/squares-tracker";
import { Label } from "@/components/board-ui";
import { KIND_LOOK } from "@/lib/board-look";
import { SquareCardArt } from "@/components/square-card-art";
import { CardGallery } from "@/components/card-gallery";
import { CARD_RATES, CARD_REACH_FEET, cardEvery, DECK_MAX, SQUARE_CARDS, cardById, dealable, type Deck } from "@/lib/square-cards";
import { lastSquaresFix } from "@/lib/squares-tracker";
import { Card, Pill, type BoardApi } from "@/components/board-kinds";

const MINE = KIND_LOOK.squares.tint;
/** Other players' colors in a race. */
const OTHERS = ["#3d8fd4", "#e0a040", "#b06ad6", "#e0607a"];

type TownHit = { name: string; st: string; geoid: string; shape: GeoJSON.Polygon | GeoJSON.MultiPolygon };

const PLACES: { id: SquaresPlace; label: string; search: string }[] = [
  { id: "city", label: "City", search: "City or town (Columbus, OH)" },
  { id: "county", label: "County", search: "County (Franklin, OH)" },
  { id: "state", label: "State park", search: "State park name" },
  { id: "national", label: "National park", search: "National park name" },
];

/** The places of a kind, with their outlines: cities from the town outlines, parks from the park outlines. */
async function loadPlaces(kind: SquaresPlace): Promise<TownHit[]> {
  if (kind === "city") {
    const fc = await (await import("@/lib/towns-overlay")).loadTowns();
    return fc.features.map((f) => ({ name: f.properties.name, st: f.properties.st, geoid: f.properties.geoid, shape: f.geometry }));
  }
  if (kind === "county") {
    const res = await fetch("/atlas/counties.geojson");
    if (!res.ok) throw new Error(`counties: ${res.status}`);
    const fc = (await res.json()) as GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon, { id: string; name: string; st: string }>;
    return fc.features.map((f) => ({ name: f.properties.name, st: f.properties.st, geoid: f.properties.id, shape: f.geometry }));
  }
  const res = await fetch("/atlas/overlays/parks.geojson");
  if (!res.ok) throw new Error(`parks: ${res.status}`);
  const fc = (await res.json()) as GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon, { id: string; name: string; st: string; level: string }>;
  return fc.features
    .filter((f) => f.properties.level === kind && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"))
    .map((f) => ({ name: f.properties.name, st: f.properties.st, geoid: f.properties.id, shape: f.geometry }));
}

/* ------------------------------------------------------------------ state */

/** Everything the card shows, worked out from the server's state. */
// eslint-disable-next-line react-refresh/only-export-components
export function readSquares(state: SquaresState) {
  const game = state.game;
  if (!game) return null;
  const grid: Grid = { zoom: game.zoom, x0: game.x0, y0: game.y0, w: game.w, h: game.h, mask: maskFromText(game.mask), count: game.total };
  const owner = new Map<number, string>();
  for (const [id, packed] of Object.entries(state.firsts)) for (const n of unpackSquares(packed)) if (inGrid(grid, n)) owner.set(n, id);
  const skips = new Set(unpackSquares(state.skips).filter((n) => inGrid(grid, n) && !owner.has(n)));
  const walled = new Map<number, string>();
  const visited = new Set(owner.keys());
  // Hard: only tiny pockets fill themselves.
  const pocketMax = game.hard ? POCKET_MAX_HARD : POCKET_MAX;
  if (game.mode === "chain") {
    // A chain race: nothing fills itself (every square of a chain is driven or taken).
  } else if (game.mode === "together") {
    for (const n of pockets(grid, visited, visited, pocketMax)) if (!skips.has(n)) walled.set(n, "");
  } else {
    // Each player's own walls close their own pockets.
    const order = [...state.players].sort((a, b) => (state.visits[b.id] ?? 0) - (state.visits[a.id] ?? 0));
    for (const player of order) {
      const walls = new Set([...owner].filter(([, id]) => id === player.id).map(([n]) => n));
      for (const n of pockets(grid, walls, visited, pocketMax)) if (!walled.has(n)) walled.set(n, player.id);
    }
  }
  const filled = new Set<number>([...visited, ...walled.keys()]);
  const done = filled.size + skips.size;
  const score = new Map<string, number>();
  for (const [, id] of owner) score.set(id, (score.get(id) ?? 0) + 1);
  if (game.mode === "race") for (const [, id] of walled) score.set(id, (score.get(id) ?? 0) + 1);
  // Today's squares count double.
  for (const [id, n] of Object.entries(state.bonus ?? {})) score.set(id, (score.get(id) ?? 0) + n);
  // Each player's biggest connected patch: the score in a Hard race.
  const patch = new Map<string, number>();
  for (const player of state.players) {
    const theirs = new Set([...owner, ...walled].filter(([, id]) => id === player.id).map(([n]) => n));
    patch.set(player.id, biggestPatch(grid, theirs));
  }
  const today = (state.today ?? []).filter((n) => inGrid(grid, n));
  // A chain race: the goal, squares cut off from their owner's chain, and your start edge.
  const chain = state.chain
    ? {
        goal: state.chain.goal,
        cut: new Set(Object.values(state.chain.cut).flatMap((packed) => unpackSquares(packed))),
        safe: new Set(unpackSquares(state.chain.safe)),
        myStart: state.chain.sides[state.me] ? startSquares(grid, state.chain.sides[state.me]!) : new Set<number>(),
      }
    : null;
  // Hard: the empty squares you're allowed to take next (touching yours; in Together, anyone's).
  const ours = game.mode === "together" ? filled : new Set([...owner, ...walled].filter(([, id]) => id === state.me).map(([n]) => n));
  const next = new Set<number>();
  if (game.hard) for (const n of ours) for (const m of neighbors(grid, n)) if (!filled.has(m) && !skips.has(m)) next.add(m);
  return {
    chain,
    patch,
    today,
    next,
    game,
    grid,
    owner,
    walled,
    skips,
    filled,
    done,
    percent: game.total ? (done / game.total) * 100 : 0,
    block: biggestBlock(grid, filled),
    score,
  };
}

/**
 * Where to head next: your leg's X (Legs on), or, after a card in a game without legs, the
 * nearest patch of empty squares (until you're filling squares again, for up to an hour).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function aimOf(state: SquaresState, view: NonNullable<ReturnType<typeof readSquares>>, fix: { lat: number; lon: number } | null) {
  if (view.chain) return null;
  if (state.legs) return state.legs.mine ? { kind: "leg" as const, square: state.legs.mine.target, n: state.legs.mine.n } : null;
  const last = state.played?.[0];
  if (!view.game.cards || state.holding[state.me] || !last || !fix || last.at <= (state.lastSquareAt ?? 0) || Date.now() - last.at > 3_600_000) return null;
  const here = squareAt(view.grid, fix.lat, fix.lon);
  if (here < 0) return null;
  const gap = nearestGap(view.grid, here, new Set([...view.filled, ...view.skips]));
  return gap == null ? null : { kind: "gap" as const, square: gap, n: 0 };
}

/**
 * The one thing to do next, for the top of the board and the game panel on the map: the card you're
 * holding (with how far to the nearest place that does it), a chain race's next move, your leg's X
 * or the nearest gap, or today's squares. Null when there's nothing in particular.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function nextStep(state: SquaresState, view: NonNullable<ReturnType<typeof readSquares>>): { mark: string; title: string; text: string } | null {
  if (!view.game || state.paused) return null;
  const fix = lastSquaresFix();
  const at = fix && Date.now() - fix.t < 10 * 60_000 ? fix : null;
  const way = (lat: number, lon: number) => {
    if (!at) return null;
    const dy = (lat - at.lat) * 69;
    const dx = (lon - at.lon) * 69 * Math.cos((at.lat * Math.PI) / 180);
    const miles = Math.hypot(dx, dy);
    const dir = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) / 45) % 8];
    return { miles, text: `${miles < 0.1 ? `${Math.max(50, Math.round((miles * 5280) / 50) * 50)} ft` : `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`} ${dir}` };
  };
  const held = state.holding[state.me];
  const card = held ? cardById(held.card) : null;
  if (held && card && !card.wild) {
    if (card.wait) {
      const left = Math.max(0, Math.ceil((held.since + card.wait * 60_000 - Date.now()) / 60_000));
      return { mark: "⏳", title: card.name, text: left ? `${left} min left. Squares don't fill till then.` : "Done any moment now." };
    }
    if (held.targets?.length) {
      const near = at ? [...held.targets].map((t) => ({ t, w: way(t[2], t[3])! })).sort((a, b) => a.w.miles - b.w.miles)[0] : null;
      return { mark: "🃏", title: card.name, text: near ? `${near.t[1]}, ${near.w.text}. Stop there and tap I'm here.` : `${card.task} The places are on the map.` };
    }
    if (held.grid?.squares.length) {
      const near = at ? [...held.grid.squares].map((n) => ({ n, w: way(...squareCenter(view.grid, n))! })).sort((a, b) => a.w.miles - b.w.miles)[0] : null;
      return { mark: "🃏", title: card.name, text: near && held.grid.squares.length <= 40 ? `${card.task} Nearest: ${near.w.text}.` : card.task };
    }
    return { mark: "🃏", title: card.name, text: card.task };
  }
  if (view.chain) {
    const c = state.chain!;
    if (c.winner) return null;
    if (c.capture) return { mark: "⏱", title: "Capturing", text: "Stay parked in the square till the timer's done." };
    const steps = c.steps[state.me];
    if (steps == null) return { mark: "🚩", title: "Start your chain", text: "Drive in from your edge (the shaded squares)." };
    const goal = way(...squareCenter(view.grid, c.goal));
    const cut = unpackSquares(c.cut[state.me] ?? "").length;
    return { mark: "🏁", title: `${steps} to go`, text: cut ? `${cut} of your squares are cut off: join them up again.` : goal ? `The goal is ${goal.text}.` : "Keep your chain growing toward the goal." };
  }
  const aim = aimOf(state, view, at);
  if (aim) {
    const w = way(...squareCenter(view.grid, aim.square));
    return aim.kind === "leg"
      ? { mark: "✕", title: `Leg ${aim.n}`, text: `Head for the X${w ? `, ${w.text}` : " on the map"}.` }
      : { mark: "◌", title: "Where next?", text: `The nearest gap is ${w ? w.text : "ringed on the map"}.` };
  }
  const todayLeft = view.today.filter((n) => !view.filled.has(n));
  if (todayLeft.length) {
    const near = at ? todayLeft.map((n) => way(...squareCenter(view.grid, n))!).sort((a, b) => a.miles - b.miles)[0] : null;
    return { mark: "✨", title: `${todayLeft.length} of today's squares`, text: `They count double till midnight${near ? `. Nearest: ${near.text}` : ""}.` };
  }
  return null;
}

/** The game's over (a chain race won, or every square filled). */
function complete0(state: SquaresState, view: NonNullable<ReturnType<typeof readSquares>>) {
  return state.chain ? Boolean(state.chain.winner) : view.done >= view.game.total;
}


/**
 * The game's squares for the main map: each a little square with how it's
 * doing (s: "filled" | "walled" | "skip" | "empty") and its color.
 */
// The map shapes for the squares game sit with the game screen that owns their colors.
// eslint-disable-next-line react-refresh/only-export-components
export function squareFeatures(state: SquaresState): GeoJSON.Feature[] | null {
  const view = readSquares(state);
  if (!view) return null;
  const { grid } = view;
  const out: GeoJSON.Feature[] = [];
  for (let i = 0; i < grid.w * grid.h; i++) {
    if (!inGrid(grid, i)) continue;
    const who = view.owner.get(i);
    const wall = view.walled.get(i);
    const s = who != null ? "filled" : wall != null ? "walled" : view.skips.has(i) ? "skip" : "empty";
    const c = who != null ? colorFor(state, who) : wall != null ? colorFor(state, wall || state.me) : "#8a857a";
    // t: one of today's squares (still to get); x: one you may take next (Hard).
    const t = s === "empty" && view.today.includes(i) ? 1 : 0;
    const x = s === "empty" && view.next.has(i) ? 1 : 0;
    out.push({ type: "Feature", id: i, properties: { s, c, t, x, n: i }, geometry: { type: "Polygon", coordinates: [squareRing(grid, i)] } });
  }
  // Where to head next: your leg's X, or the nearest gap after a card.
  const aim = aimOf(state, view, lastSquaresFix());
  if (aim) {
    const [lat, lon] = squareCenter(grid, aim.square);
    out.push({ type: "Feature", properties: { s: "target", c: MINE, card: "", name: aim.kind === "leg" ? `Leg ${aim.n}` : "Nearest gap" }, geometry: { type: "Point", coordinates: [lon, lat] } });
  }
  // A chain race's goal.
  if (view.chain) {
    const [lat, lon] = squareCenter(grid, view.chain.goal);
    out.push({ type: "Feature", properties: { s: "target", c: MINE, card: "", name: "The goal" }, geometry: { type: "Point", coordinates: [lon, lat] } });
  }
  // A grid card's square(s) (the corner, the far side…), as targets.
  const held = state.holding[state.me]?.grid;
  if (held && held.squares.length && held.squares.length <= 40)
    for (const n of held.squares) {
      const [lat, lon] = squareCenter(grid, n);
      out.push({ type: "Feature", properties: { s: "target", c: MINE, card: state.holding[state.me].card, name: cardById(state.holding[state.me].card)?.name ?? "" }, geometry: { type: "Point", coordinates: [lon, lat] } });
    }
  // Where your card can send you.
  for (const [, name, lat, lon] of state.holding[state.me]?.targets ?? []) out.push({ type: "Feature", properties: { s: "target", c: MINE, card: state.holding[state.me]?.card ?? "", name }, geometry: { type: "Point", coordinates: [lon, lat] } });
  return out;
}

/** For each "go to" card, the state's places of its kinds inside the grid (spread out past DECK_MAX). */
async function buildDeck(st: string, grid: Grid): Promise<Deck> {
  const res = await fetch(`/atlas/places/${st}.json`);
  if (!res.ok) return {};
  const file = (await res.json()) as Record<string, { id: string; name: string; lat: number; lon: number }[]>;
  const deck: Deck = {};
  for (const card of SQUARE_CARDS) {
    if (!card.cats) continue;
    const seen = new Set<string>();
    let list: [string, string, number, number][] = [];
    for (const cat of card.cats)
      for (const p of file[cat] ?? []) {
        if (seen.has(p.id) || !Number.isFinite(p.lat) || squareAt(grid, p.lat, p.lon) < 0) continue;
        seen.add(p.id);
        list.push([p.id, p.name, p.lat, p.lon]);
      }
    if (list.length > DECK_MAX) {
      const step = list.length / DECK_MAX;
      list = Array.from({ length: DECK_MAX }, (_, i) => list[Math.floor(i * step)]);
    }
    deck[card.id] = list;
  }
  return deck;
}

/* ------------------------------------------------------------------ setup */

function SquaresSetup({ api, onStarted }: { api: BoardApi; onStarted: () => void }) {
  const [kind, setKind] = useState<SquaresPlace>("city");
  const [towns, setTowns] = useState<TownHit[] | null>(null);
  const [q, setQ] = useState("");
  const [town, setTown] = useState<TownHit | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [mode, setMode] = useState<SquaresMode>("together");
  const [layout, setLayout] = useState<ChainLayout>("far");
  const [travel, setTravel] = useState<TravelMode>("car");
  const [cards, setCards] = useState(true);
  const [cardRate, setCardRate] = useState(1);
  const [hard, setHard] = useState(false);
  const [legs, setLegs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const owner = api.board.role === "owner";

  useEffect(() => {
    if (!owner) return;
    let live = true;
    setTowns(null);
    setTown(null);
    setNote(null);
    // Cities and counties are usually driven; parks walked.
    setTravel(kind === "city" || kind === "county" ? "car" : "foot");
    void loadPlaces(kind)
      .then((list) => live && setTowns(list))
      .catch(() => live && setNote("Couldn't load the list. Check your connection."));
    return () => {
      live = false;
    };
  }, [owner, kind]);

  const hits = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!towns || term.length < 2) return [];
    const [name, st] = term.split(",").map((part) => part.trim());
    // Cities by how their name starts; parks by any word ("smoky" finds Great Smoky Mountains).
    const match = (t: TownHit) => (kind === "city" || kind === "county" ? t.name.toLowerCase().startsWith(name) : t.name.toLowerCase().includes(name));
    const out = towns.filter((t) => match(t) && (!st || t.st.toLowerCase().startsWith(st)));
    out.sort((a, b) => Number(b.name.toLowerCase() === name) - Number(a.name.toLowerCase() === name) || a.name.length - b.name.length);
    return out.slice(0, 8);
  }, [towns, q, kind]);

  const sizes = useMemo(() => {
    if (!town) return [];
    return SQUARE_SIZES.map((size) => ({ ...size, grid: gridFor(town.shape, size.zoom) }));
  }, [town]);

  useEffect(() => {
    if (!sizes.length) return;
    // Start on the smallest size that's a playable count.
    const pick = sizes.find((s) => s.grid.count >= 1 && s.grid.count <= 3000) ?? sizes.find((s) => s.grid.count >= 1 && s.grid.count <= MAX_SQUARES);
    setZoom(pick?.zoom ?? null);
  }, [sizes]);

  const chosen = sizes.find((s) => s.zoom === zoom);
  /** The smallest squares that keep the count under most (the biggest size if none does). */
  const sizeUnder = (most: number) => (sizes.find((s) => s.grid.count >= 1 && s.grid.count <= most) ?? [...sizes].reverse().find((s) => s.grid.count >= 1))?.zoom ?? null;
  const presetOn = (p: Preset) =>
    mode === p.mode && travel === p.travel && cards === p.cards && (!p.cards || cardRate === p.rate) && hard === p.hard && (p.mode === "chain" || legs === p.legs) && (p.mode !== "chain" || layout === "far") && zoom === sizeUnder(p.most);
  function applyPreset(p: Preset) {
    setMode(p.mode);
    setTravel(p.travel);
    setCards(p.cards);
    setCardRate(p.rate);
    setHard(p.hard);
    setLegs(p.legs);
    if (p.mode === "chain") setLayout("far");
    setZoom(sizeUnder(p.most));
  }
  // Where the cards can send you: the state's places of each card's kinds inside the area.
  const [deck, setDeck] = useState<Deck | null>(null);
  const [gallery, setGallery] = useState(false);
  useEffect(() => {
    setDeck(null);
    if (!town || !chosen || !cards) return;
    let live = true;
    void buildDeck(town.st, chosen.grid)
      .then((d) => live && setDeck(d))
      .catch(() => live && setDeck({}));
    return () => {
      live = false;
    };
  }, [town, chosen, cards]);
  if (!owner) {
    return (
      <Card>
        <p className="text-sm text-muted">Waiting for {api.name(api.people[0]?.id)} to pick the place.</p>
      </Card>
    );
  }

  const lat = (() => {
    const ring = town ? (town.shape.type === "Polygon" ? town.shape.coordinates[0] : town.shape.coordinates[0]?.[0]) : null;
    return ring?.[0]?.[1] ?? 39;
  })();

  async function start() {
    if (!town || !chosen) return;
    setBusy(true);
    setNote(null);
    try {
      const g = chosen.grid;
      const d = cards ? (deck ?? (await buildDeck(town.st, g).catch(() => ({})))) : null;
      await setupSquares({ data: { id: api.board.id, geoid: town.geoid, city: town.name, place: kind, travel, cards, cardRate, hard, legs: legs && mode !== "chain", deck: d, state: town.st, zoom: g.zoom, mode, layout, x0: g.x0, y0: g.y0, w: g.w, h: g.h, mask: maskToText(g.mask) } });
      // Look up the everyday places (libraries, water towers…) for the game map and the cards.
      void loadSpots({ data: { id: api.board.id } }).catch(() => undefined);
      onStarted();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't start the game.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <div className="grid grid-cols-4 rounded-xl bg-bg/60 p-1">
          {PLACES.map((p) => (
            <button key={p.id} type="button" aria-pressed={kind === p.id} onClick={() => setKind(p.id)} className={"min-h-10 rounded-lg px-1 text-[13px] leading-tight " + (kind === p.id ? "bg-elevated text-ink shadow-sm" : "text-muted")}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="mt-4">
          <Label>{kind === "city" ? "Pick a city" : kind === "county" ? "Pick a county" : kind === "state" ? "Pick a state park" : "Pick a national park"}</Label>
        </div>
        {town ? (
          <div className="mt-2 flex items-center gap-2">
            <p className="min-w-0 flex-1 font-serif text-2xl leading-tight">
              {town.name}, {town.st}
            </p>
            <button type="button" onClick={() => setTown(null)} className="text-sm text-muted">
              Change
            </button>
          </div>
        ) : (
          <>
            <div className="mt-2 flex h-11 items-center gap-2 rounded-lg border border-line bg-bg px-3">
              <Search className="size-4 shrink-0 text-faint" aria-hidden />
              <input value={q} onChange={(event) => setQ(event.target.value)} placeholder={towns ? PLACES.find((p) => p.id === kind)?.search : "Loading…"} disabled={!towns} className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint" aria-label={kind === "city" ? "City or town" : kind === "county" ? "County" : "Park name"} />
            </div>
            {hits.length ? (
              <ul className="mt-2 overflow-hidden rounded-xl border border-line">
                {hits.map((hit) => (
                  <li key={hit.geoid} className="border-b border-line last:border-b-0">
                    <button type="button" onClick={() => setTown(hit)} className="flex h-11 w-full items-center px-3 text-left text-[15px] active:bg-elevated">
                      {hit.name}, {hit.st}
                    </button>
                  </li>
                ))}
              </ul>
            ) : q.trim().length >= 2 && towns ? (
              <p className="mt-2 text-sm text-muted">{kind === "city" ? "No city or town by that name." : kind === "county" ? "No county by that name." : "No park by that name."}</p>
            ) : null}
          </>
        )}
      </Card>
      {town ? (
        <>
          <Card>
            <Label>Quick start</Label>
            <p className="mt-1 text-xs text-faint">One tap sets everything below. Change anything after.</p>
            <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Quick start">
              {PRESETS.map((p) => {
                const on = presetOn(p);
                const size = sizes.find((s) => s.zoom === sizeUnder(p.most));
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => applyPreset(p)}
                    className={"w-36 shrink-0 rounded-xl border p-2.5 text-left " + (on ? "border-ink bg-elevated" : "border-line")}
                  >
                    <span className="block text-sm font-medium">{p.name}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-faint">{p.line}</span>
                    {size ? <span className="mt-1 block text-[11px] text-muted">{size.name} squares · {size.grid.count.toLocaleString()}</span> : null}
                  </button>
                );
              })}
            </div>
          </Card>
          <Card>
            <Label>Square size</Label>
            <div className="mt-2 grid gap-1.5">
              {sizes.map((size) => {
                const tooMany = size.grid.count > MAX_SQUARES;
                const none = size.grid.count < 1;
                return (
                  <button
                    key={size.id}
                    type="button"
                    disabled={tooMany || none}
                    aria-pressed={zoom === size.zoom}
                    onClick={() => setZoom(size.zoom)}
                    className={"flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 text-left disabled:opacity-45 " + (zoom === size.zoom ? "border-ink bg-elevated" : "border-line")}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px]">
                        {size.name} <span className="text-muted">· {size.line}</span>
                      </span>
                      <span className="block text-xs text-faint">
                        {squareMiles(size.zoom, lat).toFixed(2)} mi across
                        {mode === "chain" && size.zoom <= 15 ? " · good for chain races" : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm tabular-nums">{tooMany ? "Too many" : none ? "None" : `${size.grid.count.toLocaleString()} squares`}</span>
                  </button>
                );
              })}
            </div>
          </Card>
          <Card>
            <Label>Getting around</Label>
            <div className="mt-2 grid grid-cols-3 rounded-xl bg-bg/60 p-1">
              {TRAVEL_MODES.map((t) => (
                <button key={t.id} type="button" aria-pressed={travel === t.id} onClick={() => setTravel(t.id)} className={"h-10 rounded-lg text-sm " + (travel === t.id ? "bg-elevated text-ink shadow-sm" : "text-muted")}>
                  {t.name}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-faint">
              {travel === "foot"
                ? "Walking or running: squares only count up to 12 mph, so driving through doesn't."
                : travel === "bike"
                  ? "Squares only count up to 25 mph, so driving through doesn't."
                  : "Driving counts."}
            </p>
          </Card>
          <Card>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Label>Modifier cards</Label>
                <p className="mt-1 text-xs text-faint">Now and then a new square deals you a card, like "visit a historical marker". Until you do it, no more squares count for you.</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cards}
                aria-label="Modifier cards"
                onClick={() => setCards(!cards)}
                className={"relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors " + (cards ? "bg-ink" : "bg-line")}
              >
                <span className={"absolute top-1 size-5 rounded-full bg-bg transition-all " + (cards ? "left-6" : "left-1")} />
              </button>
            </div>
            {cards ? <CardDensity rate={cardRate} zoom={chosen?.zoom} onChange={setCardRate} /> : null}
            {cards ? (
              deck ? (
                <>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {dealable(deck).map((card) => (
                      <SquareCardArt key={card.id} id={card.id} width={34} />
                    ))}
                  </div>
                  <button type="button" onClick={() => setGallery(true)} className="mt-2 h-8 rounded-full border border-line px-3 text-xs">
                    What each card does
                  </button>
                  {gallery ? <CardGallery deck={deck} zoom={chosen?.zoom} rate={cardRate} onClose={() => setGallery(false)} /> : null}
                  <p className="mt-2 text-xs text-faint">
                    {dealable(deck).length} cards can come up here. "Go to" cards only if there's somewhere to go inside {town.name}
                    {SQUARE_CARDS.some((c) => c.cats && !deck[c.id]?.length) ? ` (no ${SQUARE_CARDS.filter((c) => c.cats && !deck[c.id]?.length).map((c) => c.name.toLowerCase()).slice(0, 3).join(", ")}…)` : ""}.
                  </p>
                </>
              ) : (
                <p className="mt-3 text-xs text-faint">Looking for places inside {town.name}…</p>
              )
            ) : null}
          </Card>
          {mode !== "chain" ? (
            <Card>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <Label>Legs</Label>
                  <p className="mt-1 text-xs text-faint">
                    Always somewhere to head: an X a mile or two off, in the emptiest patch around. Get there and the squares around it are yours, then the next leg. Cards still turn up on the way. With friends, everyone gets their own legs.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={legs}
                  aria-label="Legs"
                  onClick={() => setLegs(!legs)}
                  className={"relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors " + (legs ? "bg-ink" : "bg-line")}
                >
                  <span className={"absolute top-1 size-5 rounded-full bg-bg transition-all " + (legs ? "left-6" : "left-1")} />
                </button>
              </div>
            </Card>
          ) : null}
          <Card>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Label>Hard mode</Label>
                <p className="mt-1 text-xs text-faint">
                  A square only counts once you've been in it about 20 seconds (driving past doesn't), new squares have to touch ones you have, only tiny pockets fill themselves, and after half the area the easy cards drop out.
                  {mode === "race" ? " The winner is whoever holds the biggest connected patch." : ""}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hard}
                aria-label="Hard mode"
                onClick={() => setHard(!hard)}
                className={"relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors " + (hard ? "bg-ink" : "bg-line")}
              >
                <span className={"absolute top-1 size-5 rounded-full bg-bg transition-all " + (hard ? "left-6" : "left-1")} />
              </button>
            </div>
          </Card>
          <Card>
            <Label>With friends</Label>
            <div className="mt-2 grid grid-cols-3 rounded-xl bg-bg/60 p-1">
              {(
                [
                  ["together", "Together"],
                  ["race", "Race"],
                  ["chain", "Chain race"],
                ] as const
              ).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className={"h-10 rounded-lg text-sm " + (mode === id ? "bg-elevated text-ink shadow-sm" : "text-muted")}>
                  {label}
                </button>
              ))}
            </div>
            {mode === "chain" ? (
              <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Where you start">
                {(
                  [
                    ["far", "Same edge", "Everyone starts on one edge; the goal's on the far side."],
                    ["middle", "Opposite edges", "Start on opposite edges; the goal's in the middle."],
                  ] as const
                ).map(([id, label, line]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={layout === id}
                    onClick={() => setLayout(id)}
                    className={"rounded-xl border p-2.5 text-left " + (layout === id ? "border-ink bg-elevated" : "border-line")}
                  >
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="mt-0.5 block text-xs text-faint">{line}</span>
                  </button>
                ))}
              </div>
            ) : null}
            <p className="mt-2 text-xs text-faint">
              {mode === "together"
                ? "One card. Everyone's squares fill it in, and a few skips for places nobody can get into."
                : mode === "race"
                  ? "Each square goes to whoever gets there first. Most squares when the city's done wins."
                  : "Build a chain of squares from your edge to the goal; first one there wins. New squares only count touching your chain (corners too), a card takes you off it, and you have to get back to it. Park 2 minutes in someone's square to take it and cut their chain; their squares past the cut come back when they join up again."}{" "}
              Share the board to play with friends{mode === "chain" ? " (two or more)" : ""}. Only trips from now on count.
            </p>
          </Card>
          <div className="mx-4 mt-4">
            <button type="button" disabled={!chosen || busy} onClick={() => void start()} className="h-12 w-full rounded-lg bg-ink text-[15px] text-bg disabled:bg-elevated disabled:text-faint">
              {busy ? "Starting…" : chosen ? `Start · ${chosen.grid.count.toLocaleString()} squares` : "Pick a size"}
            </button>
            {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
          </div>
        </>
      ) : note ? (
        <p className="mx-4 mt-3 text-sm text-muted">{note}</p>
      ) : null}
    </>
  );
}

/**
 * One-tap setups: everything on the setup page at once. most: the square count to stay under, so
 * the squares come out the right size for the kind of game (a chain race wants big ones).
 */
type Preset = { id: string; name: string; line: string; mode: SquaresMode; travel: TravelMode; cards: boolean; rate: number; hard: boolean; legs: boolean; most: number };
const PRESETS: Preset[] = [
  { id: "explore", name: "Explore", line: "Fill in the city together, with an X to head for", mode: "together", travel: "car", cards: true, rate: 1, hard: false, legs: true, most: 3000 },
  { id: "walk", name: "On foot", line: "Walk or run it, fewer cards, small squares", mode: "together", travel: "foot", cards: true, rate: 0.7, hard: false, legs: false, most: 1500 },
  { id: "race", name: "Race", line: "Each square to whoever gets there first", mode: "race", travel: "car", cards: true, rate: 1, hard: false, legs: false, most: 1200 },
  { id: "chain", name: "Chain race", line: "Edge to goal, big squares, an afternoon's race", mode: "chain", travel: "car", cards: true, rate: 0.7, hard: false, legs: false, most: 400 },
  { id: "hard", name: "Hard mode", line: "Squares count slowly, lots of cards", mode: "together", travel: "car", cards: true, rate: 1.5, hard: true, legs: false, most: 2000 },
];

/* ------------------------------------------------------------------- card */

function colorFor(state: SquaresState, id: string) {
  if (id === state.me || state.game?.mode === "together") return MINE;
  const others = state.players.filter((p) => p.id !== state.me);
  return OTHERS[Math.max(0, others.findIndex((p) => p.id === id)) % OTHERS.length];
}

/** The city's squares, drawn small. Tap one for what's there. */
function SquaresCanvas({ state, view, picked, onPick, aim }: { state: SquaresState; view: NonNullable<ReturnType<typeof readSquares>>; picked: number | null; onPick: (square: number | null) => void; aim?: { kind: "leg" | "gap"; square: number } | null }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const wrap = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(320);
  const { grid } = view;
  const cell = Math.max(1, Math.min(18, Math.min(width / grid.w, 420 / grid.h)));
  const cw = Math.round(grid.w * cell);
  const ch = Math.round(grid.h * cell);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const size = () => setWidth(el.clientWidth);
    size();
    const watch = new ResizeObserver(size);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(cw * ratio);
    canvas.height = Math.round(ch * ratio);
    const g = canvas.getContext("2d");
    if (!g) return;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, cw, ch);
    const styles = getComputedStyle(canvas);
    const empty = styles.getPropertyValue("--color-line").trim() || "#3a372f";
    const gap = cell >= 4 ? Math.max(0.5, cell * 0.12) : 0;
    for (let i = 0; i < grid.w * grid.h; i++) {
      if (!inGrid(grid, i)) continue;
      const x = (i % grid.w) * cell;
      const y = Math.floor(i / grid.w) * cell;
      const who = view.owner.get(i);
      const wall = view.walled.get(i);
      g.globalAlpha = 1;
      if (who != null) {
        g.fillStyle = colorFor(state, who);
        // Cut off from its owner's start edge: faint until it joins up again.
        if (view.chain?.cut.has(i)) g.globalAlpha = 0.3;
      } else if (view.chain?.myStart.has(i)) {
        // Your start edge: where your chain can begin.
        g.fillStyle = MINE;
        g.globalAlpha = 0.22;
      } else if (wall != null) {
        g.fillStyle = colorFor(state, wall || state.me);
        g.globalAlpha = 0.55;
      } else if (view.skips.has(i)) {
        g.fillStyle = "#8a857a";
        g.globalAlpha = 0.5;
      } else g.fillStyle = empty;
      g.fillRect(x + gap / 2, y + gap / 2, cell - gap, cell - gap);
    }
    if (view.chain) {
      // The goal: ringed, with a dot in the middle.
      const n = view.chain.goal;
      const gx = (n % grid.w) * cell;
      const gy = Math.floor(n / grid.w) * cell;
      // Big enough to spot however small the squares are drawn.
      const r = Math.max(7, cell * 0.9);
      const ink = styles.getPropertyValue("--color-ink").trim() || "#f3f0e6";
      g.globalAlpha = 1;
      g.strokeStyle = ink;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(gx + cell / 2, gy + cell / 2, r, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = ink;
      g.beginPath();
      g.arc(gx + cell / 2, gy + cell / 2, Math.max(2, r * 0.35), 0, Math.PI * 2);
      g.fill();
    }
    // Where to head: an X for your leg (friends' faintly), a dashed ring for the nearest gap.
    const drawX = (n: number, color: string, alpha: number) => {
      const cx = (n % grid.w) * cell + cell / 2;
      const cy = Math.floor(n / grid.w) * cell + cell / 2;
      const r = Math.max(6, cell * 0.8);
      g.globalAlpha = alpha;
      g.strokeStyle = color;
      g.lineWidth = 3;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(cx - r, cy - r);
      g.lineTo(cx + r, cy + r);
      g.moveTo(cx + r, cy - r);
      g.lineTo(cx - r, cy + r);
      g.stroke();
    };
    for (const [pid, n] of Object.entries(state.legs?.others ?? {})) drawX(n, colorFor(state, pid), 0.45);
    if (aim?.kind === "leg") drawX(aim.square, MINE, 1);
    if (aim?.kind === "gap") {
      const cx = (aim.square % grid.w) * cell + cell / 2;
      const cy = Math.floor(aim.square / grid.w) * cell + cell / 2;
      g.globalAlpha = 1;
      g.strokeStyle = MINE;
      g.lineWidth = 2;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.arc(cx, cy, Math.max(7, cell * 1.2), 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }
    if (picked != null && inGrid(grid, picked)) {
      g.globalAlpha = 1;
      g.strokeStyle = styles.getPropertyValue("--color-ink").trim() || "#f3f0e6";
      g.lineWidth = 2;
      g.strokeRect((picked % grid.w) * cell - 1, Math.floor(picked / grid.w) * cell - 1, cell + 2, cell + 2);
    }
  }, [state, view, grid, cell, cw, ch, picked, aim]);

  return (
    <div ref={wrap} className="mt-3 flex justify-center">
      <canvas
        ref={ref}
        style={{ width: cw, height: ch, touchAction: "manipulation" }}
        aria-label={`The city's ${grid.count} squares, ${view.done} filled`}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const x = Math.floor((event.clientX - box.left) / cell);
          const y = Math.floor((event.clientY - box.top) / cell);
          const index = x + y * grid.w;
          onPick(x >= 0 && y >= 0 && x < grid.w && y < grid.h && inGrid(grid, index) ? index : null);
        }}
      />
    </div>
  );
}

export function SquaresBoard({ api }: { api: BoardApi }) {
  const [state, setState] = useState<SquaresState | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const onMap = useSquaresOnMap((s) => s.id === api.board.id);
  const id = api.board.id;

  const load = useRef<() => Promise<void>>(async () => undefined);
  load.current = async () => {
    try {
      // Where you are (if tracking's heard lately): a first leg starts from there.
      const fix = lastSquaresFix();
      const at = fix && Date.now() - fix.t < 10 * 60_000 ? { lat: fix.lat, lon: fix.lon } : {};
      setState(await squaresState({ data: { id, ...at } }));
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't load the game.");
    }
  };
  useEffect(() => {
    void load.current();
    // A game shared with you since the app last looked: tracking learns about it now.
    void refreshSquareGames(true);
    // While it's open: friends' squares come in.
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load.current(), 15_000);
    return () => window.clearInterval(timer);
  }, [id]);

  const view = useMemo(() => (state ? readSquares(state) : null), [state]);

  if (!state) return <p className="mx-4 mt-5 text-sm text-muted">{note ?? "Loading…"}</p>;
  if (!view)
    return (
      <SquaresSetup
        api={api}
        onStarted={() => {
          void load.current().then(() => setSquaresOnMap(id));
          // Tracking starts filling it in straight away.
          void refreshSquareGames(true);
          askForVoice(id);
        }}
      />
    );

  const { game } = view;
  const aim = aimOf(state, view, lastSquaresFix());
  const next = complete0(state, view) ? null : nextStep(state, view);
  const race = game.mode === "race";
  const chainRace = game.mode === "chain" ? state.chain : undefined;
  const skipsLeft = state.skipsAllowed - view.skips.size;
  // A Hard race is won on the biggest connected patch; otherwise squares (today's count double).
  const byPatch = race && game.hard;
  const ranked = [...state.players].map((p) => ({ ...p, score: byPatch ? view.patch.get(p.id) ?? 0 : view.score.get(p.id) ?? 0, squares: view.score.get(p.id) ?? 0 })).sort((a, b) => b.score - a.score);
  // A chain race: closest to the goal first (not started yet: last).
  const stepsOf = (pid: string) => chainRace?.steps[pid] ?? Infinity;
  if (chainRace) ranked.sort((a, b) => (chainRace.winner?.id === b.id ? 1 : 0) - (chainRace.winner?.id === a.id ? 1 : 0) || stepsOf(a.id) - stepsOf(b.id));
  const complete = chainRace ? Boolean(chainRace.winner) : view.done >= game.total;
  const pickedOwner = picked != null ? view.owner.get(picked) : undefined;
  const pickedWall = picked != null ? view.walled.get(picked) : undefined;
  const nameOf = (pid: string) => (pid === state.me ? "You" : state.players.find((p) => p.id === pid)?.name ?? "Friend");

  async function swap() {
    try {
      await swapCard({ data: { id } });
      await load.current();
      void refreshSquareGames(true);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't swap it.");
    }
  }

  async function pause(on: boolean) {
    try {
      await pauseSquares({ data: { id, on } });
      await load.current();
      squaresChanged();
      // This phone's tracking hears about it now (friends' phones when they next send).
      void refreshSquareGames(true);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't do that.");
    }
  }

  async function skip(on: boolean) {
    if (picked == null) return;
    try {
      await skipSquare({ data: { id, square: picked, on } });
      await load.current();
      squaresChanged();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't skip that one.");
    }
  }

  return (
    <>
      {chainRace?.winner ? (
        <div className="mx-4 mt-4 rounded-2xl p-4 text-center text-bg" style={{ background: colorFor(state, chainRace.winner.id) }}>
          <p className="font-serif text-3xl leading-tight">{chainRace.winner.id === state.me ? "You win!" : `${nameOf(chainRace.winner.id)} wins`}</p>
          <p className="text-sm">
            {chainRace.winner.id === state.me ? "Your chain" : "Their chain"} reached the goal{" "}
            {new Date(chainRace.winner.at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}.
          </p>
        </div>
      ) : complete ? (
        <div className="mx-4 mt-4 rounded-2xl p-4 text-center text-bg" style={{ background: MINE }}>
          <p className="font-serif text-3xl leading-tight">{game.place === "city" ? "City" : game.place === "county" ? "County" : "Park"} complete!</p>
          <p className="text-sm">
            Every square of {game.city}
            {race && ranked[0] ? ` · ${ranked[0].id === state.me ? "you win" : `${ranked[0].name} wins`}` : ""}.
          </p>
        </div>
      ) : null}
      {state.paused && !complete ? (
        <div className="mx-4 mt-4 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
          <Pause className="size-5 shrink-0 text-muted" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">
            Paused by {nameOf(state.paused.by)} since{" "}
            {new Date(state.paused.since).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}. Tracking won't fill any squares until someone carries on.
          </p>
        </div>
      ) : null}
      {next ? (
        <div className="mx-4 mt-4 flex items-center gap-3 rounded-2xl border border-ink/30 bg-elevated px-3 py-2.5" role="status" aria-label="What's next">
          <span className="grid size-9 shrink-0 place-items-center rounded-full text-base font-semibold text-bg" style={{ background: MINE }} aria-hidden>
            {next.mark}
          </span>
          <p className="min-w-0 flex-1 text-sm leading-snug">
            <span className="font-semibold">{next.title}:</span> {next.text}
          </p>
        </div>
      ) : null}
      <Card>
        <div className="flex items-baseline justify-between gap-2">
          {chainRace ? (
            <p className="font-serif text-3xl leading-tight tabular-nums">
              {chainRace.steps[state.me] == null ? "Start your chain" : chainRace.steps[state.me] === 0 ? "At the goal" : `${chainRace.steps[state.me]} to go`}
            </p>
          ) : (
            <p className="font-serif text-3xl leading-tight tabular-nums">{view.percent < 10 && view.percent > 0 ? view.percent.toFixed(1) : Math.floor(view.percent)}%</p>
          )}
          <span className="text-xs text-faint">
            {game.city}, {game.state} · {TRAVEL_MODES.find((t) => t.id === game.travel)?.name.toLowerCase()} · {chainRace ? (chainRace.layout === "middle" ? "chain race to the middle" : "chain race") : race ? "race" : "together"}
            {game.hard ? " · hard" : ""}
            {game.legs ? " · legs" : ""}
          </span>
        </div>
        {chainRace ? (
          <p className="text-sm text-muted">
            {chainRace.steps[state.me] == null
              ? "Drive in from your edge (the shaded squares): a chain starts there."
              : `Squares between your chain and the goal (the ringed one). ${unpackSquares(chainRace.cut[state.me] ?? "").length ? `${unpackSquares(chainRace.cut[state.me] ?? "").length} of yours are cut off: join them up again and they're back.` : ""}`}
          </p>
        ) : (
          <p className="text-sm text-muted">
            {view.done.toLocaleString()} of {game.total.toLocaleString()} squares
            {view.block >= 2 ? ` · biggest block ${view.block}×${view.block}` : ""}
          </p>
        )}
        {view.today.length ? (
          <p className="mt-1 text-sm">
            <span aria-hidden>✨ </span>
            {view.today.filter((n) => !view.filled.has(n)).length
              ? `${view.today.filter((n) => !view.filled.has(n)).length} of today's squares left: they glow on the map and count double until midnight.`
              : "You got all of today's squares."}
          </p>
        ) : null}
        <SquaresCanvas state={state} view={view} picked={picked} onPick={setPicked} aim={aim} />
        {chainRace && !chainRace.winner ? <CaptureBox board={id} state={state} view={view} nameOf={nameOf} onChange={() => void load.current().then(() => squaresChanged())} /> : null}
        {picked != null ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-bg/60 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              {picked === chainRace?.goal && pickedOwner == null
                ? "The goal: first chain to reach it wins."
                : pickedOwner != null
                ? chainRace
                  ? `${pickedOwner === state.me ? "Yours" : `${nameOf(pickedOwner)}'s`}${view.chain?.cut.has(picked) ? ", cut off from the start edge" : ""}${view.chain?.safe.has(picked) ? " · safe" : ""}.`
                  : race
                  ? `${nameOf(pickedOwner)} got here first.`
                  : `${nameOf(pickedOwner)} got here.`
                : pickedWall != null
                  ? "Walled in, so it counts."
                  : view.skips.has(picked)
                    ? "Skipped: nobody can get in."
                    : "Not yet."}
            </span>
            {!race && view.skips.has(picked) ? (
              <button type="button" onClick={() => void skip(false)} className="h-8 shrink-0 rounded-full border border-line px-3 text-xs">
                Unskip
              </button>
            ) : !race && pickedOwner == null && pickedWall == null && skipsLeft > 0 ? (
              <button type="button" onClick={() => void skip(true)} className="h-8 shrink-0 rounded-full border border-line px-3 text-xs">
                Can't get in · skip
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Pill on={onMap} onClick={() => setSquaresOnMap(onMap ? null : id)}>
            <span className="inline-flex items-center gap-1.5">
              <MapIcon className="size-4" aria-hidden />
              {onMap ? "On the map" : "Show on the map"}
            </span>
          </Pill>
          {!complete ? (
            <Pill on={!!state.paused} onClick={() => void pause(!state.paused)}>
              <span className="inline-flex items-center gap-1.5">
                {state.paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
                {state.paused ? "Carry on" : "Pause"}
              </span>
            </Pill>
          ) : null}
          {!race ? <span className="text-xs text-faint">{skipsLeft} {skipsLeft === 1 ? "skip" : "skips"} left</span> : null}
        </div>
        {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
      </Card>
      {game.cards ? <CardsSection board={id} state={state} nameOf={nameOf} onSwap={() => void swap()} onDone={() => void load.current().then(() => refreshSquareGames(true))} /> : null}
      <Card>
        <Label>{race || chainRace ? "The race" : "Who's filled what"}</Label>
        <ul className="mt-2 grid gap-1.5">
          {ranked.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <span className="size-3 shrink-0 rounded-sm" style={{ background: colorFor(state, p.id) }} aria-hidden />
              <span className={"min-w-0 flex-1 truncate " + (p.id === state.me ? "font-medium" : "")}>{nameOf(p.id)}</span>
              {(race && i === 0 && p.score > 0) || chainRace?.winner?.id === p.id || (chainRace && !chainRace.winner && i === 0 && stepsOf(p.id) < Infinity) ? (
                <Trophy className="size-4" style={{ color: MINE }} aria-label={chainRace?.winner?.id === p.id ? "Won" : "In the lead"} />
              ) : null}
              {chainRace ? (
                <span className="tabular-nums">
                  {chainRace.winner?.id === p.id ? "at the goal" : chainRace.steps[p.id] == null ? <span className="text-xs text-faint">not started</span> : `${chainRace.steps[p.id]} to go`}
                  <span className="ml-1 text-xs text-faint">· {(state.visits[p.id] ?? 0).toLocaleString()} held</span>
                </span>
              ) : (
                <span className="tabular-nums">
                  {p.score.toLocaleString()} <span className="text-xs text-faint">{byPatch ? "in the biggest patch" : "squares"}</span>
                  {state.bonus?.[p.id] ? <span className="ml-1 text-xs text-faint">(+{state.bonus[p.id]} today)</span> : null}
                  {state.legs ? <span className="ml-1 text-xs text-faint">· {state.legs.done[p.id] ?? 0} legs</span> : null}
                </span>
              )}
            </li>
          ))}
        </ul>
        {chainRace ? (
          <p className="mt-3 text-xs text-faint">
            A square fills in when tracking takes you through it, if it's on your start edge or touches your chain (corners count). Holding a card, nothing fills, and a card that takes you away means getting back to your chain. Park {CAPTURE_MS / 60_000} minutes in someone's square to take it (a minute to take back one of yours); their chain's cut there until they join up again. Start edges, the goal, and a square you've just taken back (for 10 minutes) are safe.
          </p>
        ) : (
        <p className="mt-3 text-xs text-faint">
          Squares fill in when tracking takes you through them{game.travel === "foot" ? " on foot (up to 12 mph)" : game.travel === "bike" ? " by bike (up to 25 mph)" : ""}, from {new Date(game.startedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })} on. Wall in a pocket of up to {game.hard ? POCKET_MAX_HARD : POCKET_MAX} squares (a big property, say) and it fills in too; circling a bigger area doesn't count.
          {game.hard ? " Hard: stay about 20 seconds in a square for it to count, and new squares have to touch yours." : ""}
        </p>
        )}
      </Card>
    </>
  );
}

/**
 * Chain race captures: parked in someone's square, take it (CAPTURE_MS, less to take one back);
 * the countdown, finished by itself while you're still there; and a warning when someone's
 * parked in one of yours.
 */
function CaptureBox({ board, state, view, nameOf, onChange }: { board: string; state: SquaresState; view: NonNullable<ReturnType<typeof readSquares>>; nameOf: (id: string) => string; onChange: () => void }) {
  const chain = state.chain!;
  const cap = chain.capture;
  const [fix, setFix] = useState(() => lastSquaresFix());
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setFix(lastSquaresFix());
      setNow(Date.now());
    }, cap ? 1000 : 3000);
    return () => window.clearInterval(timer);
  }, [cap]);
  const fresh = fix && Date.now() - fix.t < 3 * 60_000 ? fix : null;
  const here = fresh ? squareAt(view.grid, fresh.lat, fresh.lon) : -1;
  const hereOwner = here >= 0 ? view.owner.get(here) : undefined;
  const canTake = !cap && hereOwner != null && hereOwner !== state.me && !view.chain?.safe.has(here) && !state.holding[state.me] && !state.paused;
  const left = cap ? Math.max(0, cap.since + cap.needs - now) : 0;

  async function where() {
    const { readExactLocation } = await import("@/lib/nearby");
    return readExactLocation();
  }
  async function start() {
    setBusy(true);
    setMsg(null);
    try {
      const at = await where();
      await startCapture({ data: { id: board, square: squareAt(view.grid, at.lat, at.lon), lat: at.lat, lon: at.lon } });
      onChange();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Couldn't start it.");
    } finally {
      setBusy(false);
    }
  }
  // Time's up: take it (the server checks you're still there).
  const finishing = useRef(false);
  useEffect(() => {
    if (!cap || left > 0 || finishing.current) return;
    finishing.current = true;
    void (async () => {
      try {
        const at = await where();
        const res = await finishCapture({ data: { id: board, square: cap.square, lat: at.lat, lon: at.lon } });
        if (res.done) setMsg(`Taken from ${nameOf(res.from)}: their chain's cut there.`);
        onChange();
      } catch (err) {
        setMsg(err instanceof Error ? err.message : "Couldn't take it.");
        onChange();
      } finally {
        finishing.current = false;
      }
    })();
  }, [cap, left, board, nameOf, onChange]);
  async function stop() {
    await cancelCapture({ data: { id: board } }).catch(() => undefined);
    onChange();
  }
  const raids = Object.entries(chain.capturing).filter(([, c]) => view.owner.get(c.square) === state.me);
  const clock = (ms: number) => {
    const secs = Math.ceil(ms / 1000);
    return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  };
  if (!cap && !canTake && !raids.length && !msg) return null;
  return (
    <div className="mt-3 grid gap-2">
      {raids.map(([pid]) => (
        <p key={pid} className="rounded-xl bg-bg/60 px-3 py-2 text-sm" role="status">
          <span aria-hidden>⚠️ </span>
          {nameOf(pid)} is parked in one of your squares, taking it.
        </p>
      ))}
      {cap ? (
        <div className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
          <p className="min-w-0 flex-1 text-sm" role="timer" aria-live="polite">
            Taking {nameOf(view.owner.get(cap.square) ?? "")}'s square: <span className="tabular-nums font-medium">{left > 0 ? clock(left) : "now…"}</span> left. Stay parked in it.
            {here >= 0 && here !== cap.square ? " You've left it: get back in or it won't count." : ""}
          </p>
          <button type="button" onClick={() => void stop()} className="h-8 shrink-0 rounded-full border border-line px-3 text-xs">
            Call it off
          </button>
        </div>
      ) : canTake ? (
        <div className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
          <p className="min-w-0 flex-1 text-sm">
            You're in {nameOf(hereOwner!)}'s square. Park here {Math.round(CAPTURE_MS / 60_000)} minutes to take it and cut their chain.
          </p>
          <button type="button" disabled={busy} onClick={() => void start()} className="h-9 shrink-0 rounded-full bg-ink px-4 text-sm text-bg disabled:opacity-50">
            {busy ? "…" : "Capture"}
          </button>
        </div>
      ) : null}
      {msg ? <p className="text-sm text-muted">{msg}</p> : null}
    </div>
  );
}

/** Your card (if you're holding one), friends' cards, and the ones you've played. */
/** How often cards come up: a five-stop slider (rare … lots), with about how many new squares per card. */
function CardDensity({ rate, zoom, onChange, note }: { rate: number; zoom?: number; onChange: (rate: number) => void; note?: string }) {
  const at = Math.max(0, CARD_RATES.findIndex((s) => s.rate === rate));
  const every = zoom ? Math.round(cardEvery(zoom, rate)) : null;
  return (
    <div className="mt-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-muted">How many cards</span>
        <span className="text-xs font-medium">
          {CARD_RATES[at]!.name}
          {every ? <span className="font-normal text-faint"> · about 1 in {every} new squares</span> : null}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={CARD_RATES.length - 1}
        step={1}
        value={at}
        aria-label="How many cards"
        aria-valuetext={CARD_RATES[at]!.name}
        onChange={(event) => onChange(CARD_RATES[Number(event.target.value)]!.rate)}
        className="mt-1 w-full accent-ink"
      />
      <div className="flex justify-between text-[10px] text-faint">
        <span>Rare</span>
        <span>Lots</span>
      </div>
      {note ? <p className="mt-1 text-[11px] text-faint">{note}</p> : null}
    </div>
  );
}

function CardsSection({ board, state, nameOf, onSwap, onDone }: { board: string; state: SquaresState; nameOf: (id: string) => string; onSwap: () => void; onDone: () => void }) {
  const mine = state.holding[state.me];
  const card = mine ? cardById(mine.card) : null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!card?.wait) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => window.clearInterval(timer);
  }, [card?.wait]);
  const friends = Object.entries(state.holding).filter(([pid]) => pid !== state.me);
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [at, setAt] = useState<{ lat: number; lon: number } | null>(null);
  const targets = mine?.targets ?? [];
  const gridCard = mine?.grid ?? null;
  const view = useMemo(() => readSquares(state), [state]);
  const [gallery, setGallery] = useState(false);
  // Card density: anyone can change it mid-game, for everyone (shown right away, saved in the background).
  const [rate, setRate] = useState(state.game?.cardRate ?? 1);
  useEffect(() => setRate(state.game?.cardRate ?? 1), [state.game?.cardRate]);
  /** Where a grid card points, in words. */
  const gridWhere = (() => {
    if (!gridCard || !view) return null;
    if (gridCard.rule === "corner" && gridCard.squares[0] != null) {
      const k = cornerSquares(view.grid).indexOf(gridCard.squares[0]);
      return `${k >= 0 ? CORNER_NAMES[k] : "The"} corner square: it's lit up on the map.`;
    }
    if (gridCard.rule === "middle" || gridCard.rule === "far" || gridCard.rule === "start") return gridCard.squares.length ? "It's lit up on the map." : null;
    if (gridCard.rule === "edge") return `${gridCard.squares.length.toLocaleString()} squares on the outline. Any of them.`;
    if (gridCard.rule === "hole") return `${gridCard.squares.length} ${gridCard.squares.length === 1 ? "square" : "squares"} like that right now. They're lit up on the map.`;
    if (gridCard.rule === "ink") return `Any of ${gridCard.squares.length.toLocaleString()} squares a friend has.`;
    if (gridCard.rule === "run") return "Go in a straight line through five squares you don't have.";
    if (gridCard.rule === "dark") return "Any square you don't have yet, once the sun's down.";
    if (gridCard.rule === "side") return `The ${sideOf(view.grid, gridCard.squares) ?? "lit-up"} side of the map: any square along it. It's lit up.`;
    if (gridCard.rule === "target") return gridCard.squares.length ? "It's marked on the map." : null;
    if (gridCard.rule === "loop") return "Go through three squares you don't have, then come back to this one (it's lit up).";
    if (gridCard.rule === "rush") return "The clock starts with your first new square: five inside ten minutes.";
    return null;
  })();

  /** "I'm here": a location read right now, and the card's nearest place has to be within CARD_REACH_FEET. */
  async function imHere() {
    if (!card || !targets.length || checking) return;
    setChecking(true);
    setMsg(null);
    try {
      const { readExactLocation } = await import("@/lib/nearby");
      const fix = await readExactLocation();
      setAt(fix);
      const feetTo = (t: [string, string, number, number]) => Math.hypot((t[2] - fix.lat) * 69, (t[3] - fix.lon) * 69 * Math.cos((fix.lat * Math.PI) / 180)) * 5280;
      const nearest = [...targets].sort((a, b) => feetTo(a) - feetTo(b))[0];
      const feet = feetTo(nearest);
      if (feet > CARD_REACH_FEET) {
        setMsg(`Not quite: ${nearest[1]} is ${feet < 1000 ? `${Math.round(feet)} ft` : `${(feet / 5280).toFixed(1)} mi`} away. Get within ${CARD_REACH_FEET} ft.${fix.feet > CARD_REACH_FEET ? " (Your phone's location is fuzzy right now; try again in a moment.)" : ""}`);
        return;
      }
      const res = await playCard({ data: { id: board, place: nearest[0], lat: fix.lat, lon: fix.lon } });
      if (!res.done) {
        setMsg(res.why ?? "That didn't count.");
        return;
      }
      cardFinished(board, card.id, nearest[1]);
      onDone();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Couldn't check where you are.");
    } finally {
      setChecking(false);
    }
  }
  const left = card?.wait && mine ? Math.max(0, Math.ceil((mine.since + card.wait * 60_000 - Date.now()) / 60_000)) : null;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <Label>Your card</Label>
        <button type="button" onClick={() => setGallery(true)} className="h-8 rounded-full border border-line px-3 text-xs">
          All cards
        </button>
      </div>
      {gallery ? <CardGallery zoom={view?.grid.zoom} rate={rate} onClose={() => setGallery(false)} /> : null}
      {card && mine ? (
        <div className="mt-3 flex gap-4">
          {targets.length ? (
            <button type="button" onClick={() => void imHere()} aria-label={`${card.name}: I'm here`} className="shrink-0 self-start">
              <SquareCardArt id={card.id} width={112} style={{ transform: "rotate(-4deg)" }} />
            </button>
          ) : (
            <SquareCardArt id={card.id} width={112} style={{ transform: "rotate(-4deg)" }} />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-serif text-xl leading-tight">{card.name}</p>
            <p className="mt-1 text-[15px]">{card.task}</p>
            {targets.length ? <Nearest targets={targets} at={at} /> : null}
            {gridWhere ? <p className="mt-2 text-sm text-muted">{gridWhere}</p> : null}
            {targets.length ? (
              <button type="button" disabled={checking} onClick={() => void imHere()} className="mt-3 h-10 w-full rounded-lg bg-ink text-sm text-bg disabled:opacity-60">
                {checking ? "Checking where you are…" : "I'm here"}
              </button>
            ) : null}
            {msg ? <p className="mt-2 text-sm text-muted">{msg}</p> : null}
            <p className="mt-2 text-xs text-faint">
              {left != null ? `${left} min to go. ` : ""}No squares count for you until it's done
              {targets.length
                ? `. Stop at one of these, then tap the card: you need to be within ${CARD_REACH_FEET} ft (somewhere you've been before counts).`
                : gridCard
                  ? ". The app checks as you go: get there with tracking on."
                  : "; it checks itself off."}
            </p>
            {state.swapsLeft > 0 ? (
              <button type="button" onClick={onSwap} className="mt-3 h-9 rounded-full border border-line px-3 text-xs">
                Can't do it here · swap ({state.swapsLeft} left)
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-1 text-sm text-muted">No card. About 1 in {Math.round(cardEvery(view?.grid.zoom ?? 17, rate))} new squares deals one, and a long stretch without one always ends with one.</p>
      )}
      <CardDensity
        rate={rate}
        zoom={view?.grid.zoom}
        onChange={(next) => {
          setRate(next);
          void setCardRateFn({ data: { id: board, rate: next } })
            .then(() => onDone())
            .catch((err: unknown) => setMsg(err instanceof Error ? err.message : "Couldn't change that."));
        }}
        note="Changes it for everyone in the game."
      />
      {friends.length ? (
        <div className="mt-4">
          <p className="text-[11px] tracking-[0.14em] text-faint uppercase">Friends holding</p>
          <ul className="mt-2 grid gap-2">
            {friends.map(([pid, held]) => (
              <li key={pid} className="flex items-center gap-3 text-sm">
                <SquareCardArt id={held.card} width={30} />
                <span className="min-w-0 flex-1">
                  {nameOf(pid)} · {cardById(held.card)?.name}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {state.played.length ? (
        <div className="mt-4">
          <p className="text-[11px] tracking-[0.14em] text-faint uppercase">Played ({state.played.length})</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state.played.slice(0, 24).map((p) => (
              <SquareCardArt key={p.at + p.card} id={p.card} width={30} dim />
            ))}
          </div>
        </div>
      ) : null}
    </Card>
  );
}

/** "You drew a card": shown over the app when tracking deals you one. */
export function DealtCard({ card, onClose, done }: { card: string; onClose: () => void; done?: string }) {
  const info = cardById(card);
  if (!info || typeof document === "undefined") return null;
  // Over everything (the Boards screen included), wherever it's opened from.
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-6" role="dialog" aria-label="You drew a card" onClick={onClose}>
      <div className="flex max-w-xs flex-col items-center text-center" onClick={(event) => event.stopPropagation()}>
        <p className="text-[11px] tracking-[0.18em] text-[#fbf8f0]/80 uppercase">{done ? "City squares · card done" : "City squares · you drew"}</p>
        <SquareCardArt id={card} width={180} className="mt-3 animate-[deal_420ms_ease-out]" style={{ transform: "rotate(-5deg)" }} />
        <p className="mt-5 font-serif text-2xl text-[#fbf8f0]">{info.name}</p>
        <p className="mt-1 text-[15px] text-[#fbf8f0]/90">{done ? `You made it to ${done}.` : info.task}</p>
        {done ? <p className="mt-2 text-xs text-[#fbf8f0]/70">Squares count again.</p> : !info.wild ? <p className="mt-2 text-xs text-[#fbf8f0]/70">No squares count until it's done.</p> : null}
        <button type="button" onClick={onClose} className="mt-5 h-11 rounded-full bg-[#fbf8f0] px-6 text-sm text-[#1c1915]">
          Got it
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** The card's closest places, from where you are. */
function Nearest({ targets, at }: { targets: [string, string, number, number][]; at: { lat: number; lon: number } | null }) {
  const [read, setRead] = useState<{ lat: number; lon: number } | null>(null);
  // From where you are now (a location read when the card opens), the last tracked point until then.
  useEffect(() => {
    let live = true;
    void import("@/lib/nearby")
      .then((mod) => mod.readDeviceLocation())
      .then((fix) => live && setRead(fix))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const here = at ?? read ?? lastSquaresFix();
  const miles = (lat: number, lon: number) => (here ? Math.hypot((lat - here.lat) * 69, (lon - here.lon) * 69 * Math.cos((here.lat * Math.PI) / 180)) : null);
  const list = [...targets].map((t) => ({ t, d: miles(t[2], t[3]) })).sort((a, b) => (a.d ?? 0) - (b.d ?? 0)).slice(0, 3);
  return (
    <div className="mt-2">
      <p className="text-[11px] tracking-[0.14em] text-faint uppercase">{here ? "Nearest" : `${targets.length} places`}</p>
      <ul className="mt-1 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 text-sm">
        {list.map(({ t, d }) => (
          <li key={t[0]} className="flex min-w-0 gap-2">
            <span className="min-w-0 flex-1 truncate">{t[1]}</span>
            {d != null ? <span className="shrink-0 text-xs text-muted tabular-nums">{d < 0.02 ? "here" : d < 0.2 ? `${Math.round(d * 5280)} ft` : `${d.toFixed(1)} mi`}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The card at the top of the game map, instead of the atlas's: how far along
 * the game is, today's squares, the card you're holding. Tap to open the board.
 */
/** Over the game map while the game's paused: nothing fills, so say so (and let anyone carry on). */
export function GamePaused({ state, onCarryOn, onAtlas }: { state: SquaresState; onCarryOn: () => Promise<void>; onAtlas: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!state.paused) return null;
  const who = state.paused.by === state.me ? "You" : state.players.find((p) => p.id === state.paused?.by)?.name ?? "A friend";
  const since = new Date(state.paused.since).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center bg-bg/45 px-8">
      <div role="status" className="pointer-events-auto w-full max-w-72 rounded-card border border-line bg-surface/95 p-4 text-center shadow-md backdrop-blur-sm">
        <span className="mx-auto grid size-11 place-items-center rounded-full bg-elevated">
          <Pause className="size-5" aria-hidden />
        </span>
        <p className="mt-2 font-serif text-xl leading-tight">The game is paused</p>
        <p className="mt-1 text-sm text-muted">
          {who} paused it {since}. Squares won't fill until someone carries on.
        </p>
        {note ? <p className="mt-2 text-xs text-accent">{note}</p> : null}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onAtlas} className="h-10 rounded-lg border border-line text-sm">
            Atlas map
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setNote("");
              onCarryOn()
                .catch((err: unknown) => setNote(err instanceof Error ? err.message : "Couldn't carry on."))
                .finally(() => setBusy(false));
            }}
            className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-accent text-sm font-medium text-accent-ink disabled:opacity-60"
          >
            <Play className="size-4" aria-hidden />
            Carry on
          </button>
        </div>
      </div>
    </div>
  );
}

export function GameHud({ state, spots, onOpen }: { state: SquaresState; spots: number; onOpen: () => void }) {
  const view = useMemo(() => readSquares(state), [state]);
  if (!view) return null;
  const next = complete0(state, view) ? null : nextStep(state, view);
  const left = view.today.filter((n) => !view.filled.has(n)).length;
  const held = state.holding[state.me];
  const card = held ? cardById(held.card) : null;
  return (
    <button type="button" onClick={onOpen} aria-label="Open the game" className="pointer-events-auto flex w-[min(17rem,calc(100vw-5.5rem))] items-center gap-3 rounded-card border border-line bg-surface/95 px-3 py-2 text-left backdrop-blur-sm">
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] tracking-[0.14em] text-faint uppercase">
          {view.game.city} squares{view.game.hard ? " · hard" : ""}
        </span>
        <span className="mt-0.5 block font-serif text-2xl leading-none tabular-nums">{view.percent < 10 && view.percent > 0 ? view.percent.toFixed(1) : Math.floor(view.percent)}%</span>
        {next ? (
          // What to do next: the card and how far to where it's done, your X, the goal…
          <span className="mt-1 line-clamp-2 block text-xs leading-snug text-ink">
            <span className="font-semibold">{next.title}:</span> <span className="text-muted">{next.text.replace(/ Stop there and tap I'm here\.$/, "")}</span>
          </span>
        ) : (
          <span className="mt-1 block truncate text-xs text-muted">
            {left ? `✨ ${left} of today's left` : view.today.length ? "✨ Today's done" : `${view.done.toLocaleString()} of ${view.game.total.toLocaleString()}`}
            {spots ? ` · ${spots} places` : ""}
          </span>
        )}
      </span>
      {card ? (
        <span className="flex shrink-0 flex-col items-center">
          <SquareCardArt id={card.id} width={34} />
          <span className="mt-1 max-w-16 truncate text-[10px] text-muted">{card.name}</span>
        </span>
      ) : null}
    </button>
  );
}
