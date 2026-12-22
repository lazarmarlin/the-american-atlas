// The SIGHTINGS table: a match, full screen. Your rival's three slots on top, the three Haunts, yours
// below, your hand along the bottom. Tap a card for what it can do; targets light up. Every move is
// checked on the server (rules.ts), so the table only has to offer sensible ones.
import * as sfx from "@/lib/sfx";
import { SoundToggle } from "@/components/sound-toggle";
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Camera, ChevronLeft, CircleHelp, Eye, Footprints, Ghost, Lightbulb, ScrollText } from "lucide-react";
import { HAUNTS, HAUNT_RULES, HOURS, SKIES, TRAITS, cardOf, type Card, type CryptidCard } from "@/lib/sightings/cards";
import { HAND_LIMIT, SCARES_FOR_TRACKS, TRACKS_PER_GAME, blocked, evOf, nearCase, witnessMissing, gritNow, lureCost, nearby, pickable, playCost, powerOf, quick, reachOf, type Event, type Move, type Side, type Sightings, type SightingsView, type Target } from "@/lib/sightings/rules";
import { useBackClose } from "@/lib/sheet-back";
import { CardPic, CardZoom } from "@/components/sightings/sightings-card";
import { HourIcon, ProofEyes, SG, TableLight } from "@/components/sightings/sightings-theme";
import { hauntArtUrl } from "@/lib/sightings/card-images";
import { hintFor, setHintsOn, useHintsOn } from "@/lib/sightings/hints";

type Pick = {
  label: string;
  /** Which spots can be tapped. */
  spots: Target[];
  /** Can be skipped (an optional target). */
  optional?: boolean;
  done: (t: Target | null) => void;
};

const other = (s: Side): Side => (s === 0 ? 1 : 0);
const cryptid = (id: string | null) => {
  if (!id) return null;
  const c = cardOf(id);
  return c.type === "cryptid" ? c : null;
};

/** A guide talking you through a game (Your first game): what to do, and what to light up. */
export type Coach = {
  text: string;
  title?: string;
  glow?: { hand?: string; mine?: number; theirs?: number; end?: boolean; keep?: boolean };
  /** A Continue button (when the coach is only explaining). */
  onContinue?: () => void;
};

export function SightingsTable({
  view,
  send: sendMove,
  busy,
  name,
  onClose,
  note,
  onHelp,
  coach,
  allow,
  overActions,
  exitLabel = "Back to the chat",
}: {
  view: SightingsView;
  send: (m: Move) => void;
  busy: boolean;
  name: (id: string) => string;
  onClose: () => void;
  note: string | null;
  onHelp?: () => void;
  coach?: Coach | null;
  /** Checks a move before it's sent: a reason to refuse it, or null. */
  allow?: (m: Move) => string | null;
  /** More buttons when the game is over (Play again…). */
  overActions?: ReactNode;
  exitLabel?: string;
}) {
  useBackClose(onClose);
  const me: Side = view.me ?? 0;
  const foe = other(me);
  const mine = view.players[me];
  const theirs = view.players[foe];
  const myTurn = view.phase === "play" && view.active === me && view.me !== null;
  // Sounds: a shuffle as the table opens, a chime when it's your turn, the result at the end.
  useEffect(() => {
    sfx.preloadSounds(["card-", "shuffle", "your-turn", "bluff", "clash", "proof", "hoax", "got-away", "win"]);
    sfx.shuffle();
  }, []);
  useEffect(() => {
    if (myTurn) sfx.yourTurn();
  }, [myTurn, view.turn]);
  useEffect(() => {
    if (view.phase !== "over" || view.me === null) return;
    if (view.winner === me) sfx.won();
    else if (view.winner !== null) sfx.lost();
  }, [view.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<{ kind: "hand"; uid: number } | { kind: "slot"; side: Side; slot: number } | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const [hauntTip, setHauntTip] = useState<number | null>(null);
  const [list, setList] = useState<{ title: string; cards: { key: string | number; id: string }[]; done: (key: string | number) => void } | null>(null);
  const [discarding, setDiscarding] = useState<number[] | null>(null);
  const [showLog, setShowLog] = useState(false);
  const game = view as unknown as Sightings;
  const [refused, setRefused] = useState<string | null>(null);
  /** Every move goes through here: the coach (if any) gets a say first. */
  const send = (m: Move) => {
    const no = allow?.(m) ?? null;
    if (no) {
      setRefused(no);
      setSel(null);
      setPick(null);
      return;
    }
    setRefused(null);
    sendMove(m);
  };
  // Hints (not while a coach is talking).
  const hintsOn = useHintsOn();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const hint = !coach && hintsOn ? hintFor(view) : null;
  const showHint = hint && !dismissed.includes(hint.key) && !sel && !pick && !discarding ? hint : null;
  // Hints wait behind a small floating "?" and open when tapped; a new one makes it glow.
  const [hintOpen, setHintOpen] = useState(false);
  const [hintSeen, setHintSeen] = useState<string | null>(null);
  useEffect(() => setHintOpen(false), [showHint?.key]);

  // Clear choices whenever the game moves on.
  const stamp = `${view.turn}:${view.log.length}:${mine.hand.length}`;
  useEffect(() => {
    setSel(null);
    setPick(null);
  }, [stamp]);

  // What just happened, briefly.
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  /** Whose Proof just changed: its eyes glow for a moment (up, gold; down, red). */
  const [proofBeat, setProofBeat] = useState<Record<number, "up" | "down">>({});
  const [fx, setFx] = useState<Fx[]>([]);
  const alive = useRef(true);
  /** One move's events: toasts, rings, animations. Each clears itself (a cancelled timer left toasts piling up). */
  const show = (events: Event[]) => {
    // (Games from before Proof said why: a Sighting's own Proof has no reason, and its line already says +1.)
    const sightingBy = new Set(events.filter((e) => e.e === "sighting").map((e) => e.side));
    const lines = events.filter((e) => !(e.e === "proof" && !e.why && sightingBy.has(e.side))).map((e) => eventText(e, me, (s) => (s === me ? "You" : name(view.players[s].id)))).filter((t): t is string => !!t);
    const spots = new Set<string>();
    for (const e of events) if ("slot" in e) spots.add(`${e.side}:${e.slot}`);
    for (const e of events) if ("at" in e) spots.add(`${"side" in e && (e.e === "hoax" || e.e === "bluff") ? (e.e === "bluff" ? e.side : other(e.side)) : other(e.side)}:${e.at}`);
    setFlash(spots);
    const beat: Record<number, "up" | "down"> = {};
    for (const e of events) if (e.e === "proof" && e.n) beat[e.side] = e.n > 0 ? "up" : "down";
    if (Object.keys(beat).length) {
      setProofBeat(beat);
      window.setTimeout(() => alive.current && setProofBeat((b) => (b === beat ? {} : b)), 2600);
    }
    sfx.cardEvents(events, me as 0 | 1, view.players[me as 0 | 1]?.proof ?? 0);
    const made = effectsOf(events);
    setFx(made);
    const id = Date.now() + Math.random();
    const mine = lines.slice(0, 3).map((text, i) => ({ id: id + i / 10, text }));
    setToasts((t) => [...t, ...mine]);
    const ids = new Set(mine.map((x) => x.id));
    window.setTimeout(() => alive.current && setToasts((t) => t.filter((x) => !ids.has(x.id))), 4000);
    window.setTimeout(() => alive.current && setFx((f) => (f === made ? [] : f)), 1900);
    window.setTimeout(() => alive.current && setFlash((f) => (f === spots ? new Set() : f)), 2600);
  };
  // Every move since the table last looked, in order, one every 1.7s: a friend's whole turn can
  // arrive at once, and each move still plays out. (Nothing plays for what was there on opening.)
  const seenSeq = useRef<number | null>(null);
  const queued = useRef(0);
  useEffect(() => {
    const top = view.seq ?? 0;
    if (seenSeq.current === null) {
      // Opening the table: start from here.
      seenSeq.current = top;
      return;
    }
    // A new game in the same place (its moves count from 1 again).
    if (top < seenSeq.current) seenSeq.current = 0;
    const since = seenSeq.current;
    const fresh = (view.recent ?? []).filter((r) => r.seq > since);
    seenSeq.current = Math.max(since, top);
    // Moves already waiting their turn to show go first.
    const start = Math.max(0, queued.current - Date.now());
    fresh.forEach((r, i) => window.setTimeout(() => alive.current && show(r.ev), start + i * 1700));
    if (fresh.length) queued.current = Date.now() + start + fresh.length * 1700;
  }, [view.seq]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // (Set again on mount: React's dev double-mount runs the cleanup once in between.)
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // ---------------------------------------------------------------- what can be targeted
  const enemyCryptids = [0, 1, 2].filter((i) => theirs.slots[i]?.kind === "cryptid").map((slot) => ({ side: foe, slot }));
  const enemyRumors = [0, 1, 2].filter((i) => theirs.slots[i]?.kind === "rumor").map((slot) => ({ side: foe, slot }));
  const myEmpty = [0, 1, 2].filter((i) => !mine.slots[i]).map((slot) => ({ side: me, slot }));
  const enemyEmpty = [0, 1, 2].filter((i) => !theirs.slots[i]).map((slot) => ({ side: foe, slot }));
  const gearOk = (t: Target) => {
    const s = view.players[t.side].slots[t.slot];
    const ab = s?.kind === "cryptid" ? cryptid(s.inst.card)?.ability : null;
    return ab !== "cameraShy" && ab !== "unseen" && !nearby(game, t.side, t.slot, (c) => c.ability === "ward");
  };
  /** Enemy Rumors your Gear and Weather can look at (not under a Lookout). */
  const lookable = enemyRumors.filter((t) => !nearby(game, t.side, t.slot, (c) => c.perk === "lookout"));
  const weatherOk = (t: Target) => {
    const s = view.players[t.side].slots[t.slot];
    return !(s?.kind === "cryptid" && cryptid(s.inst.card)?.ability === "unseen");
  };

  /** A cryptid's arrival target (Peek, Hellfire, Wand), then the move. */
  const withArrival = (card: CryptidCard, go: (target?: Target) => void) => {
    if (card.ability === "hellfire" || card.ability === "wand" || card.ability === "talons") {
      const ok = enemyCryptids.filter((t) => pickable(game, t) && (card.ability !== "talons" || (() => {
        const s = game.players[t.side].slots[t.slot];
        return s?.kind === "cryptid" && gritNow(game, s) - s.wounds <= 2;
      })()));
      if (!ok.length) return go();
      return setPick({ label: `${card.abilityName}: pick an enemy cryptid`, spots: ok, done: (t) => go(t ?? undefined) });
    }
    if (card.body === "glow" || card.ability === "peek") {
      if (!enemyRumors.length) return go();
      return setPick({ label: "Peek: pick an enemy Rumor to look at", spots: enemyRumors, optional: true, done: (t) => go(t ?? undefined) });
    }
    go();
  };

  function handActions(uid: number): { label: string; sub?: string; act: () => void; off?: string }[] {
    const inst = mine.hand.find((x) => x.uid === uid);
    if (!inst?.card) return [];
    const card = cardOf(inst.card);
    const out: { label: string; sub?: string; act: () => void; off?: string }[] = [];
    const rumorOff = mine.rumors <= 0 ? "One Rumor a turn" : !myEmpty.length ? "No empty slot" : undefined;
    if (card.type === "cryptid") {
      const cost = lureCost(game, me, card);
      out.push({
        label: `Lure it`,
        sub: `${cost} Lure`,
        off: cost > mine.lure ? `Needs ${cost} Lure` : !myEmpty.length ? "No empty slot" : undefined,
        act: () => setPick({ label: `Lure ${card.name} to…`, spots: myEmpty, done: (t) => t && withArrival(card, (target) => send({ t: "lure", uid, slot: t.slot, ...(target ? { target } : {}) })) }),
      });
    } else if (card.type !== "hoax") {
      const play = (m: Partial<Extract<Move, { t: "play" }>>) => send({ t: "play", uid, ...m });
      const price = playCost(game, me, card);
      const off = price > mine.lure ? `Needs ${price} Lure` : undefined;
      const choose = (label: string, spots: Target[], optional = false, then?: (t: Target) => void) => {
        if (!spots.length && !optional) return;
        if (!spots.length) return play({});
        setPick({ label, spots, optional, done: (t) => (t ? (then ? then(t) : play({ target: t })) : play({})) });
      };
      let act = () => play({});
      let why: string | undefined;
      if (card.type === "gear") {
        switch (card.gear) {
          case "trailcam":
            why = lookable.length ? undefined : enemyRumors.length ? "A Lookout watches their Rumors" : "No enemy Rumor";
            act = () => choose("Trail Camera: pick an enemy Rumor", lookable);
            break;
          case "debunk": {
            const seen = lookable.filter((t) => {
              const r = theirs.slots[t.slot];
              return r?.kind === "rumor" && r.inst.card !== null;
            });
            why = lookable.length ? undefined : enemyRumors.length ? "A Lookout watches their Rumors" : "No enemy Rumor";
            act = () => choose(seen.length ? "Debunk: a Rumor you've seen is discarded (one you haven't, you look at)" : "Debunk: pick a Rumor to look at", lookable);
            break;
          }
          case "unreliable":
            why = evOf(theirs as never).witness > 0 ? undefined : "They have no Witness";
            break;
          case "skeptic":
            why = theirs.proof > 0 ? undefined : "They have no Proof yet";
            break;
          case "retraction":
            why = nearCase(theirs as never) ? undefined : "Only when they're 1 Proof from winning";
            break;
          case "witness":
            why = mine.witnessTurn === game.turn ? "One Witness card a turn" : (witnessMissing(game, me, card.when ?? "always") ?? undefined);
            break;
          case "haunt": {
            const spots = [0, 1, 2].filter((i) => game.haunts[i] !== card.becomes).map((slot) => ({ side: me, slot }));
            why = spots.length ? undefined : `Every Haunt is a ${HAUNTS[card.becomes!]} already`;
            act = () => choose(`${card.name}: which Haunt becomes a ${HAUNTS[card.becomes!]}?`, spots);
            break;
          }
          case "hoaxhunter":
            why = lookable.length ? undefined : enemyRumors.length ? "A Lookout watches their Rumors" : "No enemy Rumor";
            break;
          case "thermal": {
            const ok = enemyCryptids.filter(gearOk);
            why = ok.length ? undefined : "No enemy cryptid it can target";
            act = () => choose("Thermal Camera: pick an enemy cryptid", ok);
            break;
          }
          case "plaster": {
            const dead = mine.discard.filter((x) => cryptid(x.card));
            why = dead.length ? undefined : "No cryptid in your discard pile";
            act = () => setList({ title: "Back to your hand", cards: dead.map((x) => ({ key: x.uid, id: x.card })), done: (k) => play({ pick: Number(k) }) });
            break;
          }
          case "newspaper": {
            const legends = [...new Set(mine.deckCards.filter((id) => cardOf(id).rarity === "legendary"))];
            act = () => (legends.length ? setList({ title: "Find a Legendary", cards: legends.map((id) => ({ key: id, id })), done: (k) => play({ pick: String(k) }) }) : play({}));
            break;
          }
          case "lantern": {
            const spent = [0, 1, 2].filter((i) => {
              const s = mine.slots[i];
              return s?.kind === "cryptid" && s.spent && !s.fresh;
            });
            why = spent.length ? undefined : "None of yours is spent";
            act = () => choose("Lantern: which cryptid acts again?", spent.map((slot) => ({ side: me, slot })));
            break;
          }
          case "saltline":
            act = () => choose("Salt Line: guard which of your slots?", [0, 1, 2].map((slot) => ({ side: me, slot })));
            break;
          case "emf": {
            const glows = enemyCryptids.filter((t) => gearOk(t) && (() => {
              const s = view.players[t.side].slots[t.slot];
              return s?.kind === "cryptid" && cryptid(s.inst.card)?.body === "glow";
            })());
            const spots = [...glows, ...lookable];
            why = spots.length ? undefined : "No enemy Glow or Rumor";
            act = () => choose("EMF Meter: an enemy Glow, or a Rumor to look at", spots);
            break;
          }
          case "spotlight": {
            const ok = enemyCryptids.filter(gearOk);
            why = ok.length ? undefined : "No enemy cryptid it can target";
            act = () => choose("Spotlight: pick an enemy cryptid", ok);
            break;
          }
          case "blind": {
            const mineUp = [0, 1, 2].filter((i) => mine.slots[i]?.kind === "cryptid").map((slot) => ({ side: me, slot }));
            why = mineUp.length ? undefined : "No cryptid of yours in play";
            act = () => choose("Hunting Blind: hide which of yours?", mineUp);
            break;
          }
        }
      } else if (card.type === "weather" && card.fx) {
        const mineUp = [0, 1, 2].filter((i) => mine.slots[i]?.kind === "cryptid").map((slot) => ({ side: me, slot }));
        if (card.fx === "dust") {
          why = mineUp.length ? undefined : "No cryptid of yours in play";
          act = () =>
            choose("Dust Devil: move which of yours?", mineUp, false, (t) =>
              setPick({ label: "…to which slot? (a cryptid there swaps)", spots: [0, 1, 2].filter((i) => i !== t.slot && mine.slots[i]?.kind !== "rumor").map((slot) => ({ side: me, slot })), done: (to) => (to ? play({ target: t, to: to.slot }) : undefined) }),
            );
        }
        if (card.fx === "drizzle") {
          const rest = mine.hand.filter((x) => x.uid !== uid && x.card);
          why = rest.length ? undefined : "No other card to discard";
          act = () => setList({ title: "Discard which card?", cards: rest.map((x) => ({ key: x.uid, id: x.card! })), done: (k) => play({ pick: Number(k) }) });
        }
        if (card.fx === "mist") {
          const ready = [0, 1, 2].filter((i) => {
            const r = mine.slots[i];
            return r?.kind === "rumor" && !!r.inst.card && !!cryptid(r.inst.card) && r.set !== view.turn;
          });
          why = ready.length ? undefined : "No cryptid Rumor of yours to Confirm";
          act = () => choose("Morning Mist: Confirm which Rumor?", ready.map((slot) => ({ side: me, slot })));
        }
      } else if (card.type === "weather") {
        if (card.sky === "rain") act = () => choose("Rain: look at an enemy Rumor (optional)", lookable, true);
        if (card.sky === "snow") act = () => choose("Snowfall: make an enemy cryptid Stuck (optional)", enemyCryptids.filter(weatherOk), true);
        if (card.sky === "wind")
          act = () =>
            choose("High Wind: pick an enemy cryptid to move (optional)", enemyEmpty.length ? enemyCryptids.filter((t) => weatherOk(t) && (() => {
              const s = view.players[t.side].slots[t.slot];
              return !(s?.kind === "cryptid" && cryptid(s.inst.card)?.perk === "stubborn");
            })()) : [], true, (t) =>
              setPick({ label: "…blow it to which empty slot?", spots: enemyEmpty, done: (to) => (to ? play({ target: t, to: to.slot }) : undefined) }),
            );
      }
      out.push({ label: card.type === "bait" ? "Set out the bait" : "Play it", sub: `${price} Lure`, off: off ?? why, act });
    }
    out.push({ label: "Spread as a Rumor", sub: "face-down, free", off: rumorOff, act: () => setPick({ label: "Spread the Rumor in…", spots: myEmpty, done: (t) => t && send({ t: "rumor", uid, slot: t.slot }) }) });
    return out;
  }

  function slotActions(slot: number): { label: string; sub?: string; act: () => void; off?: string }[] {
    const s = mine.slots[slot];
    if (!s) return [];
    if (s.kind === "rumor") {
      const card = cryptid(s.inst.card);
      const cost = card ? Math.max(1, card.cost - 1) : 0;
      return [
        ...(card
          ? [
              {
                label: "Confirm it",
                sub: `${cost} Lure`,
                off: s.set === view.turn ? "From your next turn" : cost > mine.lure ? `Needs ${cost} Lure` : undefined,
                act: () => withArrival(card, (target) => send({ t: "confirm", slot, ...(target ? { target } : {}) })),
              },
            ]
          : []),
        { label: "Scrap it", sub: "discard the Rumor", act: () => send({ t: "scrap", slot }) },
      ];
    }
    const card = cryptid(s.inst.card)!;
    const notYet = s.spent ? (s.stuck ? "Stuck this turn" : "Already acted") : s.fresh && !quick(game, card, slot) ? "Just arrived" : undefined;
    const out: { label: string; sub?: string; act: () => void; off?: string }[] = [];
    const reach = reachOf(card, slot);
    const open = reach.filter((i) => !blocked(game, me, i));
    if (reach.length > 1)
      out.push({
        label: "Prowl",
        sub: card.body === "winged" ? "Flight: any Haunt" : card.ability === "longNeck" ? "this Haunt or the next" : "any Haunt",
        off: notYet ?? (!open.length ? "Nowhere it can go" : undefined),
        act: () => setPick({ label: `${card.name} prowls into…`, spots: open.map((i) => ({ side: foe, slot: i })), done: (t) => t && send({ t: "prowl", slot, ...(t.slot !== slot ? { at: t.slot } : {}) }) }),
      });
    else out.push({ label: "Prowl", sub: `into the ${HAUNTS[view.haunts[slot]!]}`, off: notYet ?? blocked(game, me, slot) ?? undefined, act: () => send({ t: "prowl", slot }) });
    if (card.body === "small") {
      const there = theirs.slots[slot];
      const strong = there?.kind === "cryptid" && powerOf(game, foe, slot, { clash: { side: me, slot } }) >= 4;
      if (strong) out.push({ label: "Slip past", sub: "a Sighting instead", off: notYet, act: () => send({ t: "prowl", slot, slip: true }) });
    }
    out.push({ label: "Roam", sub: "to another slot", off: notYet ?? (!myEmpty.length ? "No empty slot" : undefined), act: () => setPick({ label: "Roam to…", spots: myEmpty, done: (t) => t && send({ t: "roam", slot, to: t.slot }) }) });
    if (card.body === "serpent") out.push({ label: "Dive", sub: "face-down; Wounds wash off", off: notYet, act: () => send({ t: "dive", slot }) });
    return out;
  }

  const actions = !myTurn || pick ? [] : sel?.kind === "hand" ? handActions(sel.uid) : sel?.kind === "slot" && sel.side === me ? slotActions(sel.slot) : [];
  const selectedId = sel?.kind === "hand" ? (mine.hand.find((x) => x.uid === sel.uid)?.card ?? null) : sel?.kind === "slot" ? (() => {
    const s = view.players[sel.side].slots[sel.slot];
    return s?.kind === "cryptid" ? s.inst.card : s?.kind === "rumor" ? s.inst.card : null;
  })() : null;

  // ---------------------------------------------------------------- layout
  const [vw, setVw] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 390));
  const [vh, setVh] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 800));
  useEffect(() => {
    const on = () => {
      setVw(window.innerWidth);
      setVh(window.innerHeight);
    };
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const talking = !!coach || !!showHint;
  const slotW = Math.floor(Math.min((Math.min(vw, 560) - 40) / 3, (vh - 330 - (talking ? 96 : 0)) / 2 / 1.4, 150));
  const handW = Math.max(58, Math.min(84, Math.floor(slotW * 0.72)));

  const isSpot = (side: Side, slot: number) => !!pick?.spots.some((t) => t.side === side && t.slot === slot);
  const tapSlot = (side: Side, slot: number) => {
    if (pick) {
      if (isSpot(side, slot)) {
        const done = pick.done;
        setPick(null);
        setSel(null);
        done({ side, slot });
      }
      return;
    }
    const s = view.players[side].slots[slot];
    if (!s) return setSel(null);
    if (side === me && myTurn) return setSel(sel?.kind === "slot" && sel.side === side && sel.slot === slot ? null : { kind: "slot", side, slot });
    const id = s.kind === "cryptid" ? s.inst.card : s.inst.card;
    if (id) setZoom(id);
  };

  // Hold a card (in your hand, or yours on the table) to see it big, like the eye button. A drag
  // (scrolling the hand) cancels it; the tap that ends a hold doesn't also pick the card.
  const holdTimer = useRef<number | null>(null);
  const holdFrom = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const stopHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    holdFrom.current = null;
  };
  const holdToLook = (id: string | null | undefined): HoldProps =>
    id
      ? {
          onPointerDown: (e) => {
            held.current = false;
            stopHold();
            holdFrom.current = { x: e.clientX, y: e.clientY };
            holdTimer.current = window.setTimeout(() => {
              held.current = true;
              holdTimer.current = null;
              navigator.vibrate?.(12);
              setZoom(id);
            }, 450);
          },
          onPointerMove: (e) => {
            const f = holdFrom.current;
            if (f && Math.hypot(e.clientX - f.x, e.clientY - f.y) > 8) stopHold();
          },
          onPointerUp: stopHold,
          onPointerLeave: stopHold,
          onPointerCancel: stopHold,
          onContextMenu: (e) => e.preventDefault(),
        }
      : {};
  /** True (once) when this click is the end of a hold. */
  const wasHold = () => {
    const h = held.current;
    held.current = false;
    return h;
  };

  const slotCard = (side: Side, slot: number) => view.players[side].slots[slot]?.inst.card ?? null;

  const row = (side: Side) => (
    <div className="flex justify-center gap-2">
      {[0, 1, 2].map((slot) => (
        <SlotView key={slot} fx={fx.filter((f) => f.side === side && f.slot === slot)} view={view} game={game} side={side} slot={slot} me={me} width={slotW} selected={sel?.kind === "slot" && sel.side === side && sel.slot === slot} target={isSpot(side, slot) || (side === me ? coach?.glow?.mine === slot : coach?.glow?.theirs === slot)} flash={flash.has(`${side}:${slot}`)} warded={view.players[side].wards.includes(slot)} hold={side === me ? holdToLook(slotCard(side, slot)) : {}} onTap={() => !wasHold() && tapSlot(side, slot)} />
      ))}
    </div>
  );

  const extra = mine.hand.length - HAND_LIMIT;
  const endTurn = () => {
    if (extra > 0) return setDiscarding([]);
    setSel(null);
    send({ t: "end" });
  };

  return createPortal(
    <div
      role="dialog"
      aria-label="Sightings table"
      className="fixed inset-0 z-[80] flex flex-col text-white"
      style={{ background: SG.edge }}
      data-testid="sg-table"
      // Every tap on the table clicks (a card picked up, a button pressed); the moves have their own sounds.
      onClickCapture={(e) => ((e.target as Element).closest?.("button, [role=button]") ? sfx.tap() : undefined)}
    >
      <TableLight hour={view.clock} />
      {/* Rival */}
      <header className="relative flex items-center gap-2 px-2 pt-[max(env(safe-area-inset-top),0.5rem)] pb-1">
        <button type="button" aria-label="Leave the table" onClick={onClose} className="grid size-10 place-items-center rounded-full active:bg-white/10">
          <ChevronLeft className="size-6" />
        </button>
        <div className="min-w-0 flex-1">
          {/* Cards in hand go by the name, so the Proof row never runs under the buttons. */}
          <p className="flex min-w-0 items-baseline gap-2 leading-tight">
            <span className="truncate font-serif text-lg" style={{ color: SG.bone }}>{name(theirs.id)}</span>
            <span className="shrink-0 whitespace-nowrap text-[11px]" style={{ color: SG.mist }} aria-label={`${theirs.hand.length} cards in hand, ${theirs.deck} in their deck`}>{theirs.hand.length} in hand</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]" style={{ color: SG.mist }}>
            <ProofEyes n={theirs.proof} label={name(theirs.id)} beat={proofBeat[foe]} />
            {view.basic ? null : <EvidenceChips p={theirs} who="them" />}
          </div>
        </div>
        <SoundToggle className="grid size-10 place-items-center rounded-full active:bg-white/10" />
        {onHelp ? (
          <button type="button" aria-label="How to play" onClick={onHelp} className="grid size-10 place-items-center rounded-full active:bg-white/10">
            <CircleHelp className="size-5" />
          </button>
        ) : null}
        <button type="button" aria-label="What happened" onClick={() => setShowLog(true)} className="grid size-10 place-items-center rounded-full active:bg-white/10">
          <ScrollText className="size-5" />
        </button>
      </header>
      {/* What sets Fit right now: the hour, the sky and the month, in one strip. */}
      <div className="relative mx-2 mb-1 grid grid-cols-3 overflow-hidden rounded-xl text-center" style={{ background: "rgba(239,228,200,0.10)", color: SG.bone }} aria-label={`The clock: ${HOURS[view.clock]}. The sky: ${SKIES[view.sky]}. The month: ${MONTHS[(view.month ?? new Date().getMonth() + 1) - 1]}.`} data-testid="sg-clock">
        <span className="flex items-center justify-center gap-1.5 py-1.5 text-sm font-semibold">
          <HourIcon hour={view.clock} className="size-4" />
          {HOURS[view.clock]}
        </span>
        <span className="border-x py-1.5 text-sm font-semibold" style={{ borderColor: "rgba(239,228,200,0.15)" }}>{SKIES[view.sky]}</span>
        <span className="py-1.5 text-sm font-semibold">{MONTHS[(view.month ?? new Date().getMonth() + 1) - 1]}</span>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-2 px-2">
        {row(foe)}
        <div className="flex justify-center gap-2" aria-label="Haunts">
          {[0, 1, 2].map((i) => (
            <button key={i} type="button" onClick={() => setHauntTip(hauntTip === i ? null : i)} aria-expanded={hauntTip === i} aria-label={`${HAUNTS[view.haunts[i]!]}: what it does`} className="overflow-hidden rounded-md text-center shadow-[0_2px_6px_rgba(0,0,0,0.35)]" style={{ width: slotW, background: "linear-gradient(#2a3a2e, #1f2c23)", border: `1px solid ${hauntTip === i ? SG.brass : SG.brass + "55"}`, color: SG.bone }} data-testid={`sg-haunt-${i}`}>
              {hauntArtUrl(view.haunts[i]!) ? <img src={hauntArtUrl(view.haunts[i]!)!} alt="" className="block w-full object-cover" style={{ height: Math.round(slotW * 0.42) }} /> : null}
              <span className="block truncate px-2 py-1 font-serif text-[13px] italic">{view.place?.slot === i ? view.place.name : HAUNTS[view.haunts[i]!]}</span>
            </button>
          ))}
        </div>
        {hauntTip !== null && !view.basic ? (
          <p className="mx-auto max-w-sm rounded-lg px-3 py-1.5 text-center text-xs" style={{ background: "rgba(0,0,0,0.45)", color: SG.bone }} data-testid="sg-haunt-tip">
            <b>{HAUNTS[view.haunts[hauntTip]!]}{view.place?.slot === hauntTip ? ` (${view.place.name}, where you are)` : ""}.</b> {HAUNT_RULES[view.haunts[hauntTip]!]}
          </p>
        ) : null}
        {row(me)}
      </div>
      {coach && view.phase !== "opening" ? (
        <TableBubble title={coach.title} text={refused ?? coach.text} warn={!!refused} testId="sg-coach">
          {coach.onContinue ? (
            <button type="button" onClick={coach.onContinue} className="mt-2 h-9 rounded-full px-5 text-sm font-semibold" style={{ background: "#1d2a1f", color: SG.bone }} data-testid="sg-coach-next">
              Continue
            </button>
          ) : null}
        </TableBubble>
      ) : showHint && view.phase !== "opening" ? (
        <HintFloat
          hint={showHint}
          open={hintOpen}
          fresh={hintSeen !== showHint.key}
          onOpen={() => {
            setHintOpen(true);
            setHintSeen(showHint.key);
          }}
          onClose={() => setHintOpen(false)}
          onGotIt={() => setDismissed((d) => [...d, showHint.key])}
        />
      ) : null}
      {/* Me */}
      <div className="relative px-3 pb-1">
        {/* Narrow phones: the Proof kinds sit under the eyes, so End turn always fits. */}
        <div className="flex items-center gap-2.5 text-xs" style={{ color: SG.mist }}>
          <div className="flex min-w-0 flex-col items-start gap-1">
            <ProofEyes n={mine.proof} label="You" beat={proofBeat[me]} />
            {view.basic ? null : <EvidenceChips p={mine} who="you" />}
          </div>
          <span aria-label="Lure" data-testid="sg-lure" title={`Camp ${mine.camp}: your Lure each turn`} className="shrink-0 whitespace-nowrap">
            <b className="font-serif text-lg" style={{ color: SG.brass }}>{mine.lure}</b> Lure
          </span>
          <span className="shrink-0 whitespace-nowrap">{mine.deck} in deck</span>
          <span className="flex-1" />
          {myTurn ? (
            <button type="button" disabled={busy} onClick={endTurn} className={"h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold shadow-[0_0_18px_rgba(216,184,106,0.4)] disabled:opacity-50 " + (coach?.glow?.end ? "animate-pulse ring-2 ring-white" : "")} style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-end">
              End turn
            </button>
          ) : view.phase === "play" ? (
            <span className="text-white/60">{name(view.players[view.active].id)}'s turn</span>
          ) : null}
        </div>
      </div>
      {/* What the picked card can do, or what to tap. */}
      <div className="relative min-h-[3.25rem] px-3">
        {pick ? (
          <div className="flex items-center gap-2 rounded-xl bg-[#e7cf8f]/15 px-3 py-2 text-sm" data-testid="sg-pick">
            <span className="flex-1">{pick.label}</span>
            {pick.optional ? (
              <button type="button" onClick={() => {
                const done = pick.done;
                setPick(null);
                done(null);
              }} className="rounded-full border border-white/30 px-3 py-1 text-xs">
                Skip
              </button>
            ) : null}
            <button type="button" onClick={() => setPick(null)} className="rounded-full border border-white/30 px-3 py-1 text-xs">
              Cancel
            </button>
          </div>
        ) : actions.length ? (
          <div className="flex gap-1.5 overflow-x-auto pb-1" data-testid="sg-actions">
            {selectedId ? (
              <button type="button" aria-label="Look at the card" onClick={() => setZoom(selectedId)} className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10">
                <Eye className="size-5" />
              </button>
            ) : null}
            {actions.map((a) => (
              <button key={a.label} type="button" disabled={!!a.off || busy} onClick={a.act} className="shrink-0 rounded-xl bg-white/12 px-3 py-1.5 text-left disabled:opacity-40">
                <span className="block text-sm font-medium">{a.label}</span>
                <span className="block text-[11px] text-white/60">{a.off ?? a.sub}</span>
              </button>
            ))}
          </div>
        ) : note ? (
          <p className="rounded-xl bg-red-500/20 px-3 py-2 text-sm">{note}</p>
        ) : (
          <p className="px-1 py-2 text-xs text-white/50">{myTurn ? "Tap a card in your hand or one of your cryptids." : view.phase === "over" ? "" : "Waiting for your rival…"}</p>
        )}
      </div>
      {/* Hand */}
      <div className="relative flex overflow-x-auto px-3 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]" aria-label="Your hand" data-testid="sg-hand">
        {mine.hand.map((x) => {
          const chosen = (sel?.kind === "hand" && sel.uid === x.uid) || discarding?.includes(x.uid);
          return (
            <button
              key={x.uid}
              type="button"
              aria-label={x.card ? cardOf(x.card).name : "A card"}
              {...holdToLook(x.card)}
              onClick={() => {
                if (wasHold()) return;
                if (discarding) return setDiscarding(discarding.includes(x.uid) ? discarding.filter((u) => u !== x.uid) : [...discarding, x.uid]);
                if (!myTurn) return x.card && setZoom(x.card);
                setPick(null);
                setSel(chosen ? null : { kind: "hand", uid: x.uid });
              }}
              className={"-mr-3 shrink-0 select-none rounded-[6%/4.3%] shadow-[0_6px_14px_rgba(0,0,0,0.5)] [-webkit-touch-callout:none] transition-transform duration-150 last:mr-0 motion-reduce:transition-none " + (chosen ? "relative z-10 -translate-y-3" : "")}
            >
              <CardPic id={x.card ?? "back"} width={handW} className={chosen ? "ring-2 ring-[#d8b86a]" : coach?.glow?.hand && x.card === coach.glow.hand ? "animate-pulse ring-2 ring-[#d8b86a]" : ""} />
            </button>
          );
        })}
      </div>

      {/* A card just played (Gear, Weather, Bait): shown big for a moment, from whoever played it. */}
      {fx
        .filter((f) => f.kind === "played" && f.card)
        .slice(0, 1)
        .map((f) => (
          <div key={f.key} className={"pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 " + (f.side === me ? "sg-fx-played-up bottom-[30%]" : "sg-fx-played-down top-[18%]")} aria-hidden="true" data-testid="sg-fx-played">
            <div className="rounded-[6%/4.3%] shadow-[0_20px_40px_rgba(0,0,0,0.6)]">
              <CardPic id={f.card!} width={Math.min(170, Math.round(vw * 0.42))} />
            </div>
          </div>
        ))}

      {/* Toasts */}
      <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1.5" aria-live="polite">
        {toasts.slice(-4).map((t) => (
          <p key={t.id} className="sg-toast rounded-md px-4 py-2 font-serif text-[15px] shadow-[0_8px_20px_rgba(0,0,0,0.5)]" style={{ background: SG.bone, color: "#2b2118" }} data-testid="sg-toast">
            {t.text}
          </p>
        ))}
      </div>

      {view.phase === "opening" && view.me !== null && !mine.ready ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/70 p-4" data-testid="sg-opening">
          {coach ? (
            <TableBubble title={coach.title} text={refused ?? coach.text} warn={!!refused} testId="sg-coach">
              {coach.onContinue ? (
                <button type="button" onClick={coach.onContinue} className="mt-2 h-9 rounded-full px-5 text-sm font-semibold" style={{ background: "#1d2a1f", color: SG.bone }} data-testid="sg-coach-next">
                  Continue
                </button>
              ) : null}
            </TableBubble>
          ) : showHint ? (
            <HintFloat
              hint={showHint}
              open={hintOpen}
              fresh={hintSeen !== showHint.key}
              inline
              onOpen={() => {
                setHintOpen(true);
                setHintSeen(showHint.key);
              }}
              onClose={() => setHintOpen(false)}
            />
          ) : null}
          <p className="font-serif text-2xl">Your opening hand</p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {mine.hand.map((x) => (
              <button key={x.uid} type="button" onClick={() => x.card && setZoom(x.card)}>
                <CardPic id={x.card ?? "back"} width={Math.min(96, (vw - 48) / 5)} />
              </button>
            ))}
          </div>
          <p className="max-w-xs text-center text-sm text-white/70">Keep it, or shuffle it back and draw 5 new cards (once).</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => send({ t: "redraw" })} className="h-11 rounded-full border border-white/40 px-5">
              Redraw
            </button>
            <button type="button" disabled={busy} onClick={() => send({ t: "keep" })} className={"h-11 rounded-full bg-[#e7cf8f] px-6 font-semibold text-[#1d3024] " + (coach?.glow?.keep ? "animate-pulse ring-2 ring-white" : "")}>
              Keep
            </button>
          </div>
        </div>
      ) : view.phase === "opening" ? (
        <p className="absolute inset-x-0 top-24 text-center text-sm text-white/70">Waiting for your rival to settle their hand…</p>
      ) : null}

      {view.phase === "over" ? (
        <div className="absolute inset-x-4 top-1/3 z-10 rounded-2xl bg-[#f3e9d3] p-5 text-center text-[#2b2118] shadow-2xl" data-testid="sg-over">
          <p className="font-serif text-3xl">{view.winner === null ? "A draw" : view.winner === me ? "You win!" : `${name(view.players[view.winner].id)} wins`}</p>
          <p className="mt-1 text-sm">
            Proof {mine.proof}–{theirs.proof}
          </p>
          {overActions}
          <button type="button" onClick={onClose} className="mt-4 h-11 rounded-full bg-[#1d3024] px-6 text-white" data-testid="sg-exit">
            {exitLabel}
          </button>
        </div>
      ) : null}

      {discarding ? (
        <div className="absolute inset-x-0 bottom-36 z-10 mx-3 rounded-xl bg-black/85 p-3 text-sm">
          <p>Tap {extra} card{extra === 1 ? "" : "s"} in your hand to discard (7 is the most you can keep).</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => setDiscarding(null)} className="rounded-full border border-white/30 px-3 py-1">
              Cancel
            </button>
            <button type="button" disabled={discarding.length !== extra} onClick={() => {
              send({ t: "end", discard: discarding });
              setDiscarding(null);
            }} className="rounded-full bg-[#e7cf8f] px-4 py-1 font-semibold text-[#1d3024] disabled:opacity-40">
              Discard and end turn
            </button>
          </div>
        </div>
      ) : null}

      {zoom ? <CardZoom id={zoom} onClose={() => setZoom(null)} /> : null}
      {list ? (
        <div className="absolute inset-0 z-20 flex flex-col bg-black/85 p-4">
          <p className="font-serif text-xl">{list.title}</p>
          <div className="mt-3 flex flex-wrap gap-2 overflow-y-auto">
            {list.cards.map((c) => (
              <button key={c.key} type="button" onClick={() => {
                const done = list.done;
                setList(null);
                done(c.key);
              }}>
                <CardPic id={c.id} width={96} />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setList(null)} className="mt-auto h-11 rounded-full border border-white/30">
            Cancel
          </button>
        </div>
      ) : null}
      {showLog ? <LogSheet view={view} me={me} name={name} onClose={() => setShowLog(false)} /> : null}
    </div>,
    document.body,
  );
}

/** A paper slip on the table: the coach talking, or a hint. */
/** A hint behind a small floating "?": tap it to read the hint, tap again (or Got it) to put it away. */
function HintFloat({ hint, open, fresh, inline, onOpen, onClose, onGotIt }: { hint: { key: string; text: string }; open: boolean; fresh: boolean; inline?: boolean; onOpen: () => void; onClose: () => void; onGotIt?: () => void }) {
  const button = (
    <button
      type="button"
      onClick={open ? onClose : onOpen}
      aria-label={open ? "Hide the hint" : "Show a hint"}
      aria-expanded={open}
      className={"grid size-9 place-items-center rounded-full font-serif text-lg font-bold shadow-[0_6px_16px_rgba(0,0,0,0.5)] " + (fresh && !open ? "animate-pulse ring-2 ring-[#e7cf8f]/70" : "")}
      style={{ background: SG.brass, color: "#1d2a1f" }}
      data-testid="sg-hint-button"
    >
      ?
    </button>
  );
  const bubble = open ? (
    <TableBubble icon text={hint.text} testId="sg-hint">
      <div className="mt-1.5 flex gap-3 text-xs font-semibold">
        {onGotIt ? (
          <button type="button" onClick={onGotIt} className="h-7">
            Got it
          </button>
        ) : null}
        <button type="button" onClick={() => setHintsOn(false)} className="h-7 opacity-60" data-testid="sg-hints-off">
          Turn off hints
        </button>
      </div>
    </TableBubble>
  ) : null;
  if (inline) return <div className="flex w-full flex-col items-center gap-2">{bubble}{button}</div>;
  // Floats over the table just above your row, taking no room of its own.
  return (
    <div className="relative z-30 h-0">
      <div className="absolute inset-x-0 bottom-1 flex flex-col items-end gap-1.5">
        {bubble ? <div className="w-full">{bubble}</div> : null}
        <div className="pr-3">{button}</div>
      </div>
    </div>
  );
}

function TableBubble({ title, text, icon, warn, testId, children }: { title?: string; text: string; icon?: boolean; warn?: boolean; testId: string; children?: ReactNode }) {
  return (
    <div className="relative z-20 mx-3 mb-1.5 flex gap-2.5 rounded-xl px-3.5 py-2.5 shadow-[0_8px_20px_rgba(0,0,0,0.45)]" style={{ background: warn ? "#f3d9cf" : SG.bone, color: "#2b2118" }} role="status" aria-live="polite" data-testid={testId}>
      {icon ? <Lightbulb className="mt-0.5 size-4 shrink-0" style={{ color: "#8a6a1f" }} aria-hidden="true" /> : null}
      <div className="min-w-0 flex-1">
        {title ? <p className="font-serif text-lg leading-tight">{title}</p> : null}
        <p className="text-[13.5px] leading-snug">{text}</p>
        {children}
      </div>
    </div>
  );
}

type HoldProps = {
  onPointerDown?: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove?: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: () => void;
  onPointerLeave?: () => void;
  onPointerCancel?: () => void;
  onContextMenu?: (e: ReactMouseEvent<HTMLButtonElement>) => void;
};

function SlotView({ view, game, side, slot, me, width, selected, target, flash, warded, onTap, hold, fx }: { view: SightingsView; game: Sightings; side: Side; slot: number; me: Side; width: number; selected: boolean; target: boolean; flash: boolean; warded: boolean; onTap: () => void; hold?: HoldProps; fx: Fx[] }) {
  // What just happened here, animated: the card moving (one at a time), and marks over it.
  const move = fx.find((f) => f.kind === "lunge") ?? fx.find((f) => f.kind === "hit") ?? fx.find((f) => f.kind === "arrive");
  const moveClass = !move ? "" : move.kind === "lunge" ? (side === me ? "sg-fx-lunge-up" : "sg-fx-lunge-down") : move.kind === "hit" ? "sg-fx-shake" : "sg-fx-arrive";
  const s = view.players[side].slots[slot];
  const ring = target ? "ring-2 ring-[#e7cf8f] animate-pulse" : selected ? "ring-2 ring-white" : flash ? "ring-2 ring-[#ff9b6b]" : "";
  const label = s?.kind === "cryptid" ? cardOf(s.inst.card).name : s?.kind === "rumor" ? (s.inst.card ? `A Rumor (${cardOf(s.inst.card).name})` : "A Rumor") : "Empty";
  // A cryptid that has acted is turned a little, the way spent cards are on a real table.
  const spent = s?.kind === "cryptid" && game.players[side].slots[slot]?.kind === "cryptid" && (game.players[side].slots[slot] as { spent?: boolean }).spent;
  return (
    <button type="button" {...hold} onClick={onTap} aria-label={`${side === me ? "Your" : "Their"} ${HAUNTS[view.haunts[slot]!]} slot: ${label}`} className={"relative select-none rounded-[6%/4.3%] [-webkit-touch-callout:none] transition-transform duration-300 motion-reduce:transition-none " + (s ? "shadow-[0_8px_18px_rgba(0,0,0,0.5)] " : "") + (spent ? "rotate-[5deg] " : "") + moveClass + " " + ring} style={{ width, height: width * 1.4, animationDelay: move ? `${move.delay}ms` : undefined, zIndex: move?.kind === "lunge" ? 5 : undefined }} data-testid={`sg-slot-${side === me ? "me" : "them"}-${slot}`} data-kind={s?.kind ?? "empty"}>
      {!s ? (
        <span className="absolute inset-0 rounded-[6%/4.3%]" style={{ background: target ? "rgba(216,184,106,0.14)" : "rgba(0,0,0,0.16)", boxShadow: "inset 0 2px 8px rgba(0,0,0,0.35)" }}>
          {/* Photo corners: a place in the album waiting for its picture. */}
          {(["top-1 left-1 border-t-2 border-l-2", "top-1 right-1 border-t-2 border-r-2", "bottom-1 left-1 border-b-2 border-l-2", "bottom-1 right-1 border-b-2 border-r-2"] as const).map((c) => (
            <span key={c} className={"absolute size-3 " + c} style={{ borderColor: target ? SG.brass : "rgba(239,228,200,0.22)" }} />
          ))}
        </span>
      ) : s.kind === "rumor" ? (
        <>
          <CardPic id="back" width={width} />
          {s.inst.card ? (
            <span className="absolute inset-x-1 bottom-1 truncate rounded bg-black/70 px-1 text-[10px]">
              {side === me ? "" : "Seen: "}
              {cardOf(s.inst.card).name}
            </span>
          ) : null}
        </>
      ) : (
        <InPlayView game={game} side={side} slot={slot} width={width} />
      )}
      {warded ? <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full px-1.5 text-[10px] font-semibold shadow" style={{ background: SG.bone, color: "#1d2a1f" }}>Salt Line</span> : null}
      {fx.map((f) =>
        f.kind === "ghost" && f.card ? (
          <span key={f.key} className="sg-fx-ghost pointer-events-none absolute inset-0" style={{ animationDelay: `${f.delay}ms` }} aria-hidden="true">
            <CardPic id={f.card} width={width} />
          </span>
        ) : f.kind === "reveal" && f.card ? (
          <span key={f.key} className="sg-fx-reveal pointer-events-none absolute inset-0 z-10" style={{ animationDelay: `${f.delay}ms` }} aria-hidden="true">
            <CardPic id={f.card} width={width} />
          </span>
        ) : f.kind === "dmg" ? (
          <span key={f.key} className="sg-fx-float pointer-events-none absolute top-[30%] left-1/2 z-20 font-serif text-3xl font-semibold text-[#ff6b4a] [text-shadow:0_2px_6px_rgba(0,0,0,0.8)]" style={{ animationDelay: `${f.delay}ms` }} aria-hidden="true" data-testid="sg-fx-dmg">
            −{f.n}
          </span>
        ) : f.kind === "eye" ? (
          <span key={f.key} className="sg-fx-pop pointer-events-none absolute inset-0 z-20 grid place-items-center" style={{ animationDelay: `${f.delay}ms` }} aria-hidden="true" data-testid="sg-fx-eye">
            <span className="grid place-items-center rounded-full p-3 shadow-[0_0_30px_rgba(216,184,106,0.8)]" style={{ background: "rgba(20,32,25,0.85)", border: `2px solid ${SG.brass}` }}>
              <Eye className="size-8" style={{ color: SG.brass }} />
            </span>
            <span className="absolute bottom-[18%] font-serif text-xl font-semibold [text-shadow:0_2px_6px_rgba(0,0,0,0.9)]" style={{ color: SG.brass }}>
              +1 Proof
            </span>
          </span>
        ) : null,
      )}
    </button>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function InPlayView({ game, side, slot, width }: { game: Sightings; side: Side; slot: number; width: number }) {
  const s = game.players[side].slots[slot];
  if (s?.kind !== "cryptid") return null;
  const card = cardOf(s.inst.card) as CryptidCard;
  const power = powerOf(game, side, slot);
  const changed = power - card.power;
  const left = gritNow(game, s) - s.wounds;
  // Big enough to read at a glance on a small phone: about a quarter of the card's width.
  const badge = { minWidth: Math.max(28, width * 0.26), height: Math.max(28, width * 0.26), fontSize: Math.max(15, width * 0.15) };
  return (
    <>
      <CardPic id={card.id} width={width} className={s.spent ? "brightness-[0.8]" : ""} />
      <span className={"absolute bottom-[2%] left-[2%] grid place-items-center rounded-full px-1 font-bold shadow-md ring-2 ring-black/30 " + (changed > 0 ? "bg-[#e7cf8f] text-[#5a1d1a]" : changed < 0 ? "bg-[#7a8a99] text-white" : "bg-[#8b2f2a] text-white")} style={badge} aria-label={`Power ${power}${changed ? ` (${changed > 0 ? "+" : ""}${changed} from Fit and the rest)` : ""}`} data-testid="sg-power">
        {power}
      </span>
      <span className="absolute right-[2%] bottom-[2%] grid place-items-center rounded-full bg-[#33536b] px-1 font-bold text-white shadow-md ring-2 ring-black/30" style={badge} aria-label={`Grit ${left} left`}>
        {left}
      </span>
      {s.wounds ? (
        <span className="absolute top-[22%] right-[4%] rounded-full bg-red-700 px-1.5 text-[11px] font-bold shadow" aria-label={`${s.wounds} Wounds`}>
          −{s.wounds}
        </span>
      ) : null}
      {s.stuck ? <span className="absolute top-[22%] left-[4%] rounded bg-sky-200 px-1 text-[10px] font-semibold text-sky-950 shadow">Stuck</span> : null}
      {s.fresh ? <span className="absolute top-[22%] left-[4%] rounded px-1 text-[10px] font-semibold shadow" style={{ background: SG.bone, color: "#1d2a1f" }}>New</span> : null}
    </>
  );
}

/** One mark of what just happened, on a slot (or, for a played card, the middle of the table). */
type Fx = { key: string; kind: "arrive" | "lunge" | "hit" | "eye" | "ghost" | "dmg" | "reveal" | "played"; side: Side; slot: number; n?: number; card?: string; delay: number };

/** A move's events as animations, timed so they read in order: the lunge, then the hit, then what's left. */
function effectsOf(events: Event[]): Fx[] {
  const out: Fx[] = [];
  const foe = (s: Side): Side => (s === 0 ? 1 : 0);
  let i = 0;
  const add = (f: Omit<Fx, "key">) => out.push({ ...f, key: `${f.kind}-${f.side}-${f.slot}-${i++}` });
  for (const e of events) {
    switch (e.e) {
      case "lure":
      case "confirm":
      case "rumor":
        add({ kind: "arrive", side: e.side, slot: e.slot, delay: 0 });
        break;
      case "sighting":
        add({ kind: "lunge", side: e.side, slot: e.slot, delay: 0 });
        add({ kind: "eye", side: foe(e.side), slot: e.at, delay: 280 });
        break;
      case "clash":
        add({ kind: "lunge", side: e.side, slot: e.slot, delay: 0 });
        add({ kind: "hit", side: foe(e.side), slot: e.at, delay: 260 });
        break;
      case "ambush":
        add({ kind: "lunge", side: e.side, slot: e.slot, delay: 0 });
        add({ kind: "reveal", side: foe(e.side), slot: e.at, card: e.card, delay: 200 });
        break;
      case "hoax":
        add({ kind: "lunge", side: e.side, slot: 0, delay: 0 });
        add({ kind: "reveal", side: foe(e.side), slot: e.at, card: e.card, delay: 200 });
        break;
      case "bluff":
        add({ kind: "reveal", side: e.side, slot: e.at, card: e.card, delay: 200 });
        break;
      case "wound":
        add({ kind: "dmg", side: e.side, slot: e.slot, n: e.n, delay: 320 });
        break;
      case "scared":
        add({ kind: "ghost", side: e.side, slot: e.slot, card: e.card, delay: 500 });
        break;
      case "play":
        add({ kind: "played", side: e.side, slot: -1, card: e.card, delay: 0 });
        break;
    }
  }
  // A Hoax names no prowling slot: the lunge goes to whoever's slot faces it.
  for (const f of out) if (f.kind === "lunge" && events.some((e) => e.e === "hoax")) {
    const h = events.find((e): e is Extract<Event, { e: "hoax" }> => e.e === "hoax")!;
    if (f.side === h.side) f.slot = h.at;
  }
  return out;
}

export function eventText(e: Event, me: Side, who: (s: Side) => string): string | null {
  const name = (id: string) => cardOf(id).name;
  switch (e.e) {
    case "sighting":
      return e.side === me ? "A Sighting! +1 Proof" : `${who(e.side)}: a Sighting, +1 Proof`;
    case "proof": {
      // A Sighting has its own line; every other way to gain or lose Proof says what happened.
      if (e.why === "sighting" || !e.n) return null;
      const kind = e.kind === "footprint" ? "a Footprint" : e.kind === "witness" ? "a Witness" : "a Photo";
      const mine = e.side === me;
      const what = e.n > 0 ? `+${e.n} Proof (${kind})` : `${mine ? "lose" : "loses"} ${-e.n} Proof`;
      const head = mine ? "You" : who(e.side);
      // Out of cards: the Proof goes to the other player, so say whose deck it was.
      const why = e.why === "deck out" ? (mine ? `${who(e.side === 0 ? 1 : 0)}'s deck ran out` : "your deck ran out") : e.why;
      return `${head}: ${what}${why ? `, ${why}` : ""}`;
    }
    case "clash":
      return `A Clash: ${e.dealt} dealt, ${e.took} taken`;
    case "ambush":
      return `Ambush! It was ${name(e.card)}`;
    case "hoax":
      return `A Hoax: ${name(e.card)}`;
    case "bluff":
      return `The Rumor was only ${name(e.card)}`;
    case "scared":
      return `${name(e.card)} was Scared Off`;
    case "play":
      return e.side === me ? null : `${who(e.side)} played ${name(e.card)}`;
    case "lure":
      return e.side === me ? null : `${who(e.side)} lured ${name(e.card)}`;
    case "confirm":
      return `${who(e.side)} confirmed ${name(e.card)}`;
    case "rumor":
      return e.side === me ? null : `${who(e.side)} spread a Rumor`;
    default:
      return null;
  }
}

function LogSheet({ view, me, name, onClose }: { view: SightingsView; me: Side; name: (id: string) => string; onClose: () => void }) {
  useBackClose(onClose);
  const lines = useMemo(() => [...view.log].reverse().slice(0, 60), [view.log]);
  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-[#f3e9d3] text-[#2b2118]" role="dialog" aria-label="What happened">
      <div className="flex items-center gap-2 px-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <button type="button" aria-label="Back" onClick={onClose} className="grid size-10 place-items-center">
          <ChevronLeft className="size-6" />
        </button>
        <p className="font-serif text-xl">What happened</p>
      </div>
      <ol className="flex-1 overflow-y-auto px-5 pb-6 text-sm">
        {lines.map((l, i) => (
          <li key={i} className="border-b border-black/10 py-1.5">
            <span className="text-[#6b5d48]">Turn {l.turn} · </span>
            {l.side === null ? "" : l.side === me ? "You: " : `${name(view.players[l.side].id)}: `}
            {l.text}
          </li>
        ))}
      </ol>
      <div className="border-t border-black/10 px-5 py-3 text-xs text-[#6b5d48]">
        Fit: +1 Power each when the Clock matches a cryptid's hour, it's in one of its habitats, and the Sky matches its weather. {Object.values(TRAITS).length} kinds, each with a trait.
      </div>
    </div>
  );
}

export type { Card };

/** Proof by kind: a case needs at least two kinds (or one of each at 4). Then the Scare Offs toward Tracks. */
function EvidenceChips({ p, who }: { p: { proof: number; ev?: { photo: number; footprint: number; witness: number }; scares?: number; tracks?: number }; who: "you" | "them" }) {
  const ev = evOf(p as never);
  const [tip, setTip] = useState(false);
  const chip = (Icon: typeof Camera, n: number, word: string) => (
    <span className={"inline-flex items-center gap-0.5 " + (n ? "" : "opacity-40")} aria-label={`${n} ${word}${n === 1 ? "" : "s"}`}>
      <Icon className="size-3" />
      {n}
    </span>
  );
  const done = (p.tracks ?? 0) >= TRACKS_PER_GAME;
  const scares = done ? SCARES_FOR_TRACKS : Math.min(p.scares ?? 0, SCARES_FOR_TRACKS);
  const owner = who === "you" ? "You've" : "They've";
  return (
    <span className="relative inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="inline-flex items-center gap-1.5" data-testid="sg-evidence" title="Proof by kind: Photos, Footprints, Witnesses">
        {chip(Camera, ev.photo, "Photo")}
        {chip(Footprints, ev.footprint, "Footprint")}
        {chip(Eye, ev.witness, "Witness")}
      </span>
      <button
        type="button"
        onClick={() => setTip((t) => !t)}
        className={"inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 " + (done ? "opacity-40 line-through" : "")}
        style={{ background: "rgba(255,255,255,0.08)" }}
        aria-label={done ? "Tracks used for this game" : `${scares} of ${SCARES_FOR_TRACKS} Scare Offs toward Tracks`}
        data-testid={`sg-scares-${who}`}
      >
        <Ghost className="size-3" />
        {scares}/{SCARES_FOR_TRACKS}
      </button>
      {tip ? (
        <span
          role="status"
          onClick={() => setTip(false)}
          className="absolute left-0 top-full z-30 mt-1 w-60 whitespace-normal rounded-lg p-2 text-xs leading-snug shadow-lg"
          style={{ background: "rgba(10,14,11,0.94)", color: SG.bone, border: `1px solid ${SG.edge}` }}
          data-testid={`sg-scares-tip-${who}`}
        >
          <b>Tracks.</b> Scare Off {SCARES_FOR_TRACKS} enemy cryptids and the tracks they leave are +1 Proof (a Footprint), once a game.{" "}
          {done ? (who === "you" ? "You've had yours." : "They've had theirs.") : `${owner} scared off ${scares} so far.`}
        </span>
      ) : null}
    </span>
  );
}
