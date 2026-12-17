// SIGHTINGS with printed cards: one phone on the table keeps everything that's fiddly on paper. The
// Clock and Sky, both players' Proof, Camp and Lure, the Wounds on each cryptid, and each cryptid's
// Power with its Fit worked out (put a cryptid in a slot and the helper does the adding). Kept on this
// device, so a game can be put down and picked up.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, CircleHelp, Minus, Plus, Search, X } from "lucide-react";
import type { HuntKind } from "@/lib/cryptids";
import { CARDS, HAUNTS, HAUNT_KINDS, HOURS, SKIES, cardOf, type CryptidCard, type Hour, type Sky } from "@/lib/sightings/cards";
import { PROOF_TO_WIN, powerOf, type Side, type Sightings } from "@/lib/sightings/rules";
import { useBackClose } from "@/lib/sheet-back";
import { CardPic, CardZoom } from "@/components/sightings/sightings-card";
import { GuideSheet } from "@/components/sightings/sightings-guide";
import { HourIcon, ProofEyes, SG, TableLight } from "@/components/sightings/sightings-theme";

type SlotNote = { kind: "empty" } | { kind: "rumor" } | { kind: "cryptid"; card: string; wounds: number };
type Seat = { name: string; proof: number; camp: number; lure: number; slots: [SlotNote, SlotNote, SlotNote] };
type Table = { v: 1; seats: [Seat, Seat]; haunts: [HuntKind, HuntKind, HuntKind]; clock: Hour; sky: Sky; turn: number; active: Side; started: boolean };

const KEY = "sightings-companion";
const EMPTY: SlotNote = { kind: "empty" };
const seat = (name: string): Seat => ({ name, proof: 0, camp: 0, lure: 0, slots: [EMPTY, EMPTY, EMPTY] });
const fresh = (): Table => ({ v: 1, seats: [seat("Player 1"), seat("Player 2")], haunts: ["woods", "water", "park"], clock: "night", sky: "clear", turn: 0, active: 0, started: false });
const NEXT: Record<Hour, Hour> = { day: "dusk", dusk: "night", night: "day" };
const CRYPTIDS = CARDS.filter((c): c is CryptidCard => c.type === "cryptid");

function load(): Table {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) || "null") as Table | null;
    return t?.v === 1 ? t : fresh();
  } catch {
    return fresh();
  }
}

/** The helper's notes as a game the rules engine can read, for Power. */
function asGame(t: Table): Sightings {
  const slots = (s: Seat) =>
    s.slots.map((n, i) => (n.kind === "cryptid" ? { kind: "cryptid" as const, inst: { uid: i + 1, card: n.card }, wounds: n.wounds, fresh: false, spent: false, stuck: false } : null));
  const player = (s: Seat) => ({ id: s.name, deck: [], hand: [], discard: [], slots: slots(s), proof: s.proof, camp: s.camp, lure: s.lure, rumors: 0, discount: 0, wards: [], ready: true, seen: [] });
  return { k: "sightings", rng: 0, players: [player(t.seats[0]), player(t.seats[1])], haunts: t.haunts, clock: t.clock, sky: t.sky, turn: t.turn, active: t.active, phase: "play", winner: null, boosts: [], log: [], last: [], nextUid: 10 } as unknown as Sightings;
}

/** Power now, and why (the Fit and the rest). */
function powerWhy(t: Table, side: Side, slot: number): { power: number; parts: string[] } | null {
  const n = t.seats[side].slots[slot];
  if (n.kind !== "cryptid") return null;
  const card = cardOf(n.card) as CryptidCard;
  const power = powerOf(asGame(t), side, slot);
  const parts = [`${card.power} printed`];
  if (card.hour === t.clock) parts.push(`+1 ${HOURS[t.clock]}, its hour`);
  if (card.habitats.includes(t.haunts[slot])) parts.push(`+1 ${HAUNTS[t.haunts[slot]]}, its home`);
  if (card.sky && card.sky === t.sky) parts.push(`+1 ${SKIES[t.sky]}, its weather`);
  const fitted = (card.hour === t.clock ? 1 : 0) + (card.habitats.includes(t.haunts[slot]) ? 1 : 0) + (card.sky && card.sky === t.sky ? 1 : 0);
  const rest = power - card.power - fitted;
  if (rest > 0) parts.push(`+${rest} from the cards around it (Pack, lights)`);
  if (rest < 0) parts.push(`${rest} from an enemy (Flatwoods Monster)`);
  parts.push("Charge, Night Vision and Clash effects come on top");
  return { power, parts };
}

export function CompanionTable({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const [t, setT] = useState<Table>(load);
  const [guide, setGuide] = useState(false);
  const [edit, setEdit] = useState<{ side: Side; slot: number } | null>(null);
  const [lookup, setLookup] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(t));
    } catch {
      /* fine */
    }
  }, [t]);
  const change = (f: (x: Table) => void) =>
    setT((cur) => {
      const next = structuredClone(cur);
      f(next);
      return next;
    });
  const winner = t.seats.findIndex((s) => s.proof >= PROOF_TO_WIN);

  const nextTurn = () =>
    change((x) => {
      if (x.started) x.active = x.active === 0 ? 1 : 0;
      x.started = true;
      x.turn += 1;
      x.clock = NEXT[x.clock];
      const s = x.seats[x.active];
      s.camp = Math.min(6, s.camp + 1);
      s.lure = s.camp;
    });

  if (!t.started) return createPortal(<Setup t={t} change={change} onStart={nextTurn} onClose={onClose} />, document.body);

  const who = t.seats[t.active];
  return createPortal(
    <div role="dialog" aria-label="Table helper" className="fixed inset-0 z-[80] flex flex-col text-white" style={{ background: SG.edge }} data-testid="sg-companion">
      <TableLight hour={t.clock} />
      <header className="relative flex items-center gap-1 px-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <button type="button" aria-label="Back" onClick={onClose} className="grid size-10 place-items-center rounded-full active:bg-white/10">
          <ChevronLeft className="size-6" />
        </button>
        <p className="flex-1 font-serif text-xl" style={{ color: SG.bone }}>
          Table helper
        </p>
        <button type="button" aria-label="Look up a card" onClick={() => setLookup(true)} className="grid size-10 place-items-center rounded-full active:bg-white/10">
          <Search className="size-5" />
        </button>
        <button type="button" aria-label="How to play" onClick={() => setGuide(true)} className="grid size-10 place-items-center rounded-full active:bg-white/10">
          <CircleHelp className="size-5" />
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-2 overflow-y-auto px-3 pb-2">
        <SeatBar t={t} side={1} change={change} />
        <SlotRow t={t} side={1} onEdit={(slot) => setEdit({ side: 1, slot })} />
        <div className="flex justify-center gap-2">
          {t.haunts.map((h, i) => (
            <span key={i} className="flex-1 truncate rounded-md px-2 py-1 text-center font-serif text-[13px] italic" style={{ background: "linear-gradient(#2a3a2e, #1f2c23)", border: `1px solid ${SG.brass}55`, color: SG.bone }}>
              {HAUNTS[h]}
            </span>
          ))}
        </div>
        <SlotRow t={t} side={0} onEdit={(slot) => setEdit({ side: 0, slot })} />
        <SeatBar t={t} side={0} change={change} />
        <div className="mt-1 flex flex-wrap justify-center gap-1.5" role="radiogroup" aria-label="The Sky">
          {(Object.keys(SKIES) as Sky[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={t.sky === k} onClick={() => change((x) => void (x.sky = k))} className="h-8 rounded-full px-3 text-xs" style={t.sky === k ? { background: SG.bone, color: "#1d2a1f" } : { background: "rgba(239,228,200,0.08)", color: SG.mist }}>
              {SKIES[k]}
            </button>
          ))}
        </div>
      </div>

      <footer className="relative flex items-center gap-3 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)]" style={{ background: "rgba(0,0,0,0.25)" }}>
        <HourIcon hour={t.clock} className="size-7 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-lg leading-tight" style={{ color: SG.bone }} data-testid="sg-comp-turn">
            {winner >= 0 ? `${t.seats[winner]!.name} wins` : `${who.name}'s turn`}
          </p>
          <p className="truncate text-xs" style={{ color: SG.mist }}>
            Turn {t.turn}, {HOURS[t.clock]}. Draw a card{t.turn === 1 ? " (not on the very first turn)" : ""}, then play.
          </p>
        </div>
        <button type="button" onClick={nextTurn} disabled={winner >= 0} className="h-11 shrink-0 rounded-full px-5 text-sm font-semibold shadow-[0_0_18px_rgba(216,184,106,0.4)] disabled:opacity-40" style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-comp-next">
          End turn
        </button>
      </footer>

      {winner >= 0 ? (
        <div className="absolute inset-x-4 top-1/3 z-10 rounded-2xl p-5 text-center shadow-2xl" style={{ background: SG.bone, color: "#2b2118" }}>
          <p className="font-serif text-3xl">{t.seats[winner]!.name} wins!</p>
          <p className="mt-1 text-sm">
            {t.seats[0].name} {t.seats[0].proof}, {t.seats[1].name} {t.seats[1].proof}
          </p>
          <button type="button" onClick={() => setT({ ...fresh(), seats: [seat(t.seats[0].name), seat(t.seats[1].name)] })} className="mt-4 h-11 rounded-full px-6 text-white" style={{ background: "#1d3024" }}>
            New game
          </button>
        </div>
      ) : null}

      {edit ? <SlotEditor t={t} at={edit} change={change} onClose={() => setEdit(null)} /> : null}
      {lookup ? <Lookup onClose={() => setLookup(false)} /> : null}
      {guide ? <GuideSheet onClose={() => setGuide(false)} /> : null}
    </div>,
    document.body,
  );
}

function Setup({ t, change, onStart, onClose }: { t: Table; change: (f: (x: Table) => void) => void; onStart: () => void; onClose: () => void }) {
  const deal = () =>
    change((x) => {
      const kinds = [...HAUNT_KINDS].sort(() => Math.random() - 0.5);
      x.haunts = [kinds[0]!, kinds[1]!, kinds[2]!];
    });
  const dupes = new Set(t.haunts).size < 3;
  return (
    <div role="dialog" aria-label="Table helper" className="fixed inset-0 z-[80] flex flex-col overflow-y-auto text-white" style={{ background: SG.edge }} data-testid="sg-companion-setup">
      <TableLight hour="dusk" />
      <div className="relative mx-auto w-full max-w-md px-5 pt-[max(env(safe-area-inset-top),0.75rem)] pb-8">
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Back" onClick={onClose} className="-ml-2 grid size-10 place-items-center rounded-full">
            <ChevronLeft className="size-6" />
          </button>
          <p className="font-serif text-3xl" style={{ color: SG.bone }}>
            Table helper
          </p>
        </div>
        <p className="mt-2 text-sm leading-relaxed" style={{ color: SG.mist }}>
          For playing with printed cards. Lay the phone beside the table: it keeps the Clock, the Sky, everyone's Proof and Lure, and the Wounds on each cryptid, and works out Power for you.
        </p>

        <p className="mt-6 font-serif text-xl" style={{ color: SG.bone }}>
          Who's playing
        </p>
        {[0, 1].map((i) => (
          <label key={i} className="mt-2 flex items-center gap-3">
            <span className="w-16 text-sm" style={{ color: SG.mist }}>
              {i === 0 ? "Goes first" : "Second"}
            </span>
            <input value={t.seats[i]!.name} onChange={(e) => change((x) => void (x.seats[i as Side].name = e.target.value.slice(0, 24) || `Player ${i + 1}`))} className="h-11 flex-1 rounded-xl px-3 text-[15px]" style={{ background: "rgba(239,228,200,0.10)", color: SG.bone }} aria-label={i === 0 ? "The player who goes first" : "The other player"} />
          </label>
        ))}
        <button type="button" onClick={() => change((x) => void (x.seats = [x.seats[1], x.seats[0]]))} className="mt-2 text-xs underline" style={{ color: SG.mist }}>
          Swap who goes first
        </button>

        <p className="mt-6 font-serif text-xl" style={{ color: SG.bone }}>
          The three Haunts
        </p>
        <p className="text-sm" style={{ color: SG.mist }}>
          Set them to the Haunt cards you dealt, left to right as the first player sees them.
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {t.haunts.map((h, i) => (
            <select key={i} value={h} onChange={(e) => change((x) => void (x.haunts[i] = e.target.value as HuntKind))} className="h-11 rounded-xl px-2 text-sm" style={{ background: "rgba(239,228,200,0.10)", color: SG.bone }} aria-label={`Haunt ${i + 1}`}>
              {HAUNT_KINDS.map((k) => (
                <option key={k} value={k} style={{ color: "#000" }}>
                  {HAUNTS[k]}
                </option>
              ))}
            </select>
          ))}
        </div>
        <button type="button" onClick={deal} className="mt-2 text-xs underline" style={{ color: SG.mist }}>
          Deal them for me
        </button>
        {dupes ? <p className="mt-1 text-xs" style={{ color: "#f0b0a0" }}>Each Haunt can only be dealt once.</p> : null}

        <button type="button" disabled={dupes} onClick={onStart} className="mt-8 h-12 w-full rounded-full text-[15px] font-semibold disabled:opacity-40" style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-comp-start">
          Start the game
        </button>
        <p className="mt-2 text-center text-xs" style={{ color: SG.mist }}>
          Shuffle, draw 5 each (one redraw allowed), and the first player skips their first draw.
        </p>
      </div>
    </div>
  );
}

function SeatBar({ t, side, change }: { t: Table; side: Side; change: (f: (x: Table) => void) => void }) {
  const s = t.seats[side];
  const active = t.active === side;
  const btn = "grid size-9 place-items-center rounded-full active:bg-white/15";
  return (
    <div className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: active ? "rgba(216,184,106,0.14)" : "rgba(239,228,200,0.05)", border: `1px solid ${active ? SG.brass + "66" : "transparent"}` }} data-testid={`sg-comp-seat-${side}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-serif text-lg leading-tight" style={{ color: SG.bone }}>
          {s.name}
        </p>
        <div className="mt-0.5 flex items-center gap-1">
          <button type="button" aria-label={`${s.name}: one less Proof`} onClick={() => change((x) => void (x.seats[side].proof = Math.max(0, x.seats[side].proof - 1)))} className="grid size-7 place-items-center rounded-full active:bg-white/15">
            <Minus className="size-3.5" />
          </button>
          <ProofEyes n={s.proof} label={s.name} size={16} />
          <button type="button" aria-label={`${s.name}: one more Proof`} onClick={() => change((x) => void (x.seats[side].proof = Math.min(PROOF_TO_WIN, x.seats[side].proof + 1)))} className="grid size-7 place-items-center rounded-full active:bg-white/15" data-testid={`sg-comp-proof-${side}`}>
            <Plus className="size-3.5" />
          </button>
        </div>
      </div>
      <div className="text-center">
        <div className="flex items-center">
          <button type="button" aria-label={`${s.name}: spend 1 Lure`} onClick={() => change((x) => void (x.seats[side].lure = Math.max(0, x.seats[side].lure - 1)))} className={btn} data-testid={`sg-comp-spend-${side}`}>
            <Minus className="size-4" />
          </button>
          <span className="w-8 font-serif text-2xl" style={{ color: SG.brass }} data-testid={`sg-comp-lure-${side}`}>
            {s.lure}
          </span>
          <button type="button" aria-label={`${s.name}: 1 more Lure (Bait)`} onClick={() => change((x) => void (x.seats[side].lure += 1))} className={btn}>
            <Plus className="size-4" />
          </button>
        </div>
        <p className="text-[11px]" style={{ color: SG.mist }}>
          Lure, Camp {s.camp}
        </p>
      </div>
    </div>
  );
}

function SlotRow({ t, side, onEdit }: { t: Table; side: Side; onEdit: (slot: number) => void }) {
  return (
    <div className="flex justify-center gap-2">
      {t.seats[side].slots.map((n, slot) => {
        const why = powerWhy(t, side, slot);
        const card = n.kind === "cryptid" ? (cardOf(n.card) as CryptidCard) : null;
        return (
          <button key={slot} type="button" onClick={() => onEdit(slot)} className="relative flex h-[84px] flex-1 flex-col items-center justify-center overflow-hidden rounded-lg px-1 text-center" style={{ background: "rgba(0,0,0,0.22)", boxShadow: "inset 0 2px 8px rgba(0,0,0,0.35)" }} aria-label={`${t.seats[side].name}, ${HAUNTS[t.haunts[slot]]}: ${card ? `${card.name}, Power ${why!.power}, ${card.grit - (n.kind === "cryptid" ? n.wounds : 0)} Grit left` : n.kind === "rumor" ? "a Rumor" : "empty"}`} data-testid={`sg-comp-slot-${side}-${slot}`}>
            {card && n.kind === "cryptid" ? (
              <>
                <span className="line-clamp-2 font-serif text-[13px] leading-tight" style={{ color: SG.bone }}>
                  {card.name}
                </span>
                <span className="mt-1 flex items-center gap-1.5">
                  <span className="grid min-w-6 place-items-center rounded-full px-1 text-xs font-bold text-white" style={{ background: why!.power > card.power ? "#8a6a1f" : "#8b2f2a" }} data-testid="sg-comp-power">
                    {why!.power}
                  </span>
                  <span className="grid min-w-6 place-items-center rounded-full px-1 text-xs font-bold text-white" style={{ background: "#33536b" }}>
                    {card.grit - n.wounds}
                  </span>
                </span>
                {n.wounds ? (
                  <span className="mt-0.5 text-[10px]" style={{ color: "#f0b0a0" }}>
                    {n.wounds} Wound{n.wounds === 1 ? "" : "s"}
                  </span>
                ) : null}
              </>
            ) : n.kind === "rumor" ? (
              <span className="font-serif text-sm italic" style={{ color: SG.mist }}>
                A Rumor
              </span>
            ) : (
              <span className="text-xs" style={{ color: "rgba(239,228,200,0.35)" }}>
                Empty
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function SlotEditor({ t, at, change, onClose }: { t: Table; at: { side: Side; slot: number }; change: (f: (x: Table) => void) => void; onClose: () => void }) {
  useBackClose(onClose);
  const [q, setQ] = useState("");
  const n = t.seats[at.side].slots[at.slot];
  const why = powerWhy(t, at.side, at.slot);
  const set = (note: SlotNote) => change((x) => void (x.seats[at.side].slots[at.slot] = note));
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return CRYPTIDS.filter((c) => !s || c.name.toLowerCase().includes(s)).slice(0, 40);
  }, [q]);
  return (
    <div className="absolute inset-0 z-20 flex flex-col" style={{ background: "#f3e9d3", color: "#2b2118" }} role="dialog" aria-label="This slot" data-testid="sg-comp-editor">
      <div className="flex items-center gap-2 px-3 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2">
        <p className="flex-1 font-serif text-xl">
          {t.seats[at.side].name}, {HAUNTS[t.haunts[at.slot]]}
        </p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center">
          <X className="size-5" />
        </button>
      </div>
      {n.kind === "cryptid" && why ? (
        <div className="mx-3 flex gap-3 rounded-xl bg-white/70 p-3">
          <CardPic id={n.card} width={86} />
          <div className="min-w-0 flex-1">
            <p className="font-serif text-lg leading-tight">
              Power {why.power}, Grit {(cardOf(n.card) as CryptidCard).grit - n.wounds} left
            </p>
            <ul className="mt-1 text-xs leading-snug text-[#5b4c3a]">
              {why.parts.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <span>Wounds</span>
              <button type="button" aria-label="One less Wound" onClick={() => set({ ...n, wounds: Math.max(0, n.wounds - 1) })} className="grid size-9 place-items-center rounded-full border border-black/20">
                <Minus className="size-4" />
              </button>
              <span className="w-5 text-center font-semibold" data-testid="sg-comp-wounds">
                {n.wounds}
              </span>
              <button type="button" aria-label="One more Wound" onClick={() => set({ ...n, wounds: n.wounds + 1 })} className="grid size-9 place-items-center rounded-full border border-black/20" data-testid="sg-comp-wound">
                <Plus className="size-4" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="mx-3 mt-3 flex gap-2">
        <button type="button" onClick={() => (set(EMPTY), onClose())} className="h-10 flex-1 rounded-full border border-black/20 text-sm">
          Empty
        </button>
        <button type="button" onClick={() => (set({ kind: "rumor" }), onClose())} className="h-10 flex-1 rounded-full border border-black/20 text-sm">
          A Rumor (face-down)
        </button>
        {n.kind === "cryptid" ? (
          <button type="button" onClick={() => (set(EMPTY), onClose())} className="h-10 flex-1 rounded-full text-sm text-white" style={{ background: "#8b2f2a" }}>
            Scared Off
          </button>
        ) : null}
      </div>
      <label className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-black/15 bg-white/70 px-3">
        <Search className="size-4 opacity-50" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={n.kind === "cryptid" ? "Put a different cryptid here" : "Which cryptid is here?"} className="h-11 flex-1 bg-transparent text-[15px] outline-none" aria-label="Find a cryptid" data-testid="sg-comp-search" />
      </label>
      <ul className="mt-2 flex-1 overflow-y-auto px-3 pb-6">
        {list.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => (set({ kind: "cryptid", card: c.id, wounds: 0 }), onClose())} className="flex w-full items-center justify-between border-b border-black/10 py-2.5 text-left">
              <span className="font-serif text-[17px]">{c.name}</span>
              <span className="text-xs text-[#6b5d48]">
                {c.power} Power, {c.grit} Grit
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Lookup({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const [q, setQ] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return CARDS.filter((c) => !s || c.name.toLowerCase().includes(s)).slice(0, 60);
  }, [q]);
  return (
    <div className="absolute inset-0 z-20 flex flex-col" style={{ background: "#f3e9d3", color: "#2b2118" }} role="dialog" aria-label="Look up a card">
      <div className="flex items-center gap-2 px-3 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2">
        <p className="flex-1 font-serif text-xl">Look up a card</p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center">
          <X className="size-5" />
        </button>
      </div>
      <label className="mx-3 flex items-center gap-2 rounded-xl border border-black/15 bg-white/70 px-3">
        <Search className="size-4 opacity-50" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Any card's name" className="h-11 flex-1 bg-transparent text-[15px] outline-none" aria-label="Card name" />
      </label>
      <div className="mt-3 grid flex-1 grid-cols-3 content-start gap-2 overflow-y-auto px-3 pb-6">
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => setZoom(c.id)} aria-label={c.name}>
            <CardPic id={c.id} width={104} />
          </button>
        ))}
      </div>
      {zoom ? <CardZoom id={zoom} onClose={() => setZoom(null)} /> : null}
    </div>
  );
}

/** Start over (kept here so the Play tab can offer it). */
export function resetCompanion() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* fine */
  }
}
