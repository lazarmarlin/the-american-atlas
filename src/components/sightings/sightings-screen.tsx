// SIGHTINGS, from the Hunt (Cards): play on your own (Your first game, the computer, the table helper for
// printed cards), your collection, packs to open, decks, the rules, and printing.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, Printer, Share2 } from "lucide-react";
import { GUIDE, PRINT_PAGES } from "@/lib/sightings/guide";
import { GuideBlocks } from "@/components/sightings/sightings-guide";
import { chooseCardBack, useCardBack } from "@/lib/sightings/card-back";
import { useSacredOn } from "@/lib/sightings/prefs";
import { FIELD_ODDS, PACK_ODDS } from "@/lib/sightings/collection";
import { CARDS, CARD_BACKS, REGIONS, TRAITS, goldOk, photoOk, regionsOf, type Body, type CryptidCard, type Region, SEASONS, fieldText, seasonOfMonth, VARIANTS, VARIANT_IDS, GOLD_PER_CARD, goldSerial, baseOf, nameWithVariant, variantOf, DECK_SIZE, RULES, STARTERS, cardOf, deckProblem, isLegend, isSacred, type Card } from "@/lib/sightings/cards";
import { COUNTIES_PER_PACK, type Collection } from "@/lib/sightings/collection";
import { useBackClose } from "@/lib/sheet-back";
import { ScreenHeader } from "@/components/screen-header";
import { CardPic, CardZoom } from "@/components/sightings/sightings-card";
import { deckCode, fromDeckCode } from "@/lib/sightings/deck-code";
import { TradeStarter } from "@/components/sightings/sightings-trade";
import { GoldReveal, PackCard, chime } from "@/components/sightings/sightings-pack";
import { PlayTab } from "@/components/sightings/sightings-play";
import { MarketTab } from "@/components/sightings/sightings-market";
import { WINS_PER_PACK } from "@/lib/sightings/market-prices";

type Tab = "play" | "collection" | "packs" | "market" | "decks" | "rules" | "print";
const TABS: [Tab, string][] = [
  ["play", "Play"],
  ["collection", "Collection"],
  ["packs", "Packs"],
  ["market", "Market"],
  ["decks", "Decks"],
  ["rules", "How to play"],
  ["print", "Print"],
];
const KINDS: [string, (c: Card) => boolean][] = [
  ["All", () => true],
  ["Cryptids", (c) => c.type === "cryptid"],
  ["Rare", (c) => c.rarity === "rare"],
  ["Ultra Rare", (c) => c.rarity === "ultra"],
  ["Legendary", (c) => c.rarity === "legendary"],
  ["Sacred", (c) => c.rarity === "sacred"],
  ["Special", (c) => c.type === "cryptid" && !!c.of],
  ["Albums", (c) => c.type === "cryptid" && !c.of],
  ["Gear", (c) => c.type === "gear"],
  ["Weather", (c) => c.type === "weather"],
  ["Hoaxes", (c) => c.type === "hoax"],
  ["Bait", (c) => c.type === "bait"],
];

const SET: Card[] = CARDS;

export default function SightingsScreen({ onClose, start = "play" }: { onClose: () => void; start?: Tab }) {
  useBackClose(onClose);
  const [tab, setTab] = useState<Tab>(start);
  const [col, setCol] = useState<Collection | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const reload = () =>
    void import("@/lib/sightings/collection")
      .then(({ myCollection }) => myCollection())
      .then(setCol)
      .catch(() => setErr("Couldn't load your cards. Check your connection."));
  useEffect(reload, []);

  return createPortal(
    <div role="dialog" aria-label="Sightings cards" className="fixed inset-0 z-[75] flex flex-col bg-bg text-ink" data-testid="sg-screen">
      <div className="pt-[env(safe-area-inset-top)]">
        <ScreenHeader eyebrow="The cryptid card game" title="Sightings" onBack={onClose} subtitle={col ? `${Object.entries(col.owned).filter(([id, n]) => n > 0 && !variantOf(id)).length} of ${SET.length} cards · ${col.packs.left} pack${col.packs.left === 1 ? "" : "s"} to open` : undefined} />
        <div className="flex gap-1 overflow-x-auto px-3 pb-2" role="tablist">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={"h-9 shrink-0 rounded-full px-3.5 text-sm " + (tab === id ? "bg-ink text-bg" : "border border-line text-muted")}>
              {label}
              {id === "packs" && col?.packs.left ? <span className="ml-1.5 rounded-full bg-accent px-1.5 text-xs text-white">{col.packs.left}</span> : null}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-[max(env(safe-area-inset-bottom),1rem)]">
        {err && !col ? <p className="p-4 text-sm text-muted">{err}</p> : null}
        {tab === "play" ? <PlayTab col={col} onPrint={() => setTab("print")} /> : null}
        {tab === "collection" ? <CollectionTab col={col} /> : null}
        {tab === "market" ? <MarketTab onChanged={reload} onPacks={() => setTab("packs")} /> : null}
        {tab === "packs" ? <PacksTab col={col} onOpened={reload} /> : null}
        {tab === "decks" ? <DecksTab col={col} onSaved={reload} /> : null}
        {tab === "rules" ? <RulesTab /> : null}
        {tab === "print" ? <PrintTab col={col} /> : null}
      </div>
    </div>,
    document.body,
  );
}

function useColumns() {
  const [w, setW] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 390));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const cols = w < 520 ? 3 : w < 820 ? 4 : 6;
  return { cols, cardW: Math.floor((Math.min(w, 1000) - 32 - (cols - 1) * 8) / cols) };
}

function CollectionTab({ col }: { col: Collection | null }) {
  const [kind, setKind] = useState(0);
  const [have, setHave] = useState<"all" | "yours" | "missing">("all");
  const [zoom, setZoom] = useState<Card | null>(null);
  const { cardW } = useColumns();
  const owned = (id: string) => (col?.owned[id] ?? 0) > 0;
  const sacredOn = useSacredOn();
  // Off: the sacred figures' cards aren't shown (any you already have still are).
  const inKind = SET.filter((c) => KINDS[kind]![1](c) && (sacredOn || !isSacred(c.id) || owned(c.id)));
  const yours = inKind.filter((c) => owned(c.id)).length;
  // Variant copies you have of the cards in this list.
  const variantList = Object.entries(col?.owned ?? {}).filter(([id, n]) => variantOf(id) && n > 0 && inKind.some((c) => c.id === baseOf(id))) as [string, number][];
  const [zoomVariant, setZoomVariant] = useState<string | null>(null);
  const [trading, setTrading] = useState<string | null>(null);
  const shown = inKind.filter((c) => have === "all" || (have === "yours") === owned(c.id));
  const where = (id: string) => {
    if (!col) return "";
    const parts: string[] = [];
    if (col.from.starter[id]) parts.push(`${col.from.starter[id]} from the starter decks`);
    if (col.from.caught[id]) parts.push(`${col.from.caught[id]} for catching it in the Hunt`);
    if (col.from.packs[id]) parts.push(`${col.from.packs[id]} from packs`);
    return parts.length ? `You have ${parts.join(", ")}.` : "You don't have this one yet: catch it in the Hunt, or find it in a pack.";
  };
  return (
    <div className="px-4">
      <div className="flex gap-1.5 overflow-x-auto pb-2">
        {KINDS.map(([label], i) => (
          <button key={label} type="button" onClick={() => setKind(i)} className={"h-8 shrink-0 rounded-full px-3 text-xs " + (kind === i ? "bg-elevated font-medium text-ink" : "text-muted")}>
            {label}
          </button>
        ))}
      </div>
      <div className="mb-3 grid grid-cols-3 gap-1 rounded-full bg-elevated p-1 text-sm" role="tablist" aria-label="Which cards">
        {(
          [
            ["all", `All ${inKind.length}`],
            ["yours", `Yours ${yours}`],
            ["missing", `Missing ${inKind.length - yours}`],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={have === id} onClick={() => setHave(id)} className={"h-9 rounded-full " + (have === id ? "bg-ink font-medium text-bg" : "text-muted")} data-testid={`sg-have-${id}`}>
            {label}
          </button>
        ))}
      </div>
      {KINDS[kind]![0] === "Special" ? <SpecialCards col={col} have={have} cardW={cardW} onZoom={setZoom} onZoomVariant={setZoomVariant} /> : null}
      {KINDS[kind]![0] === "Albums" ? <Albums col={col} onZoom={setZoom} /> : null}
      {KINDS[kind]![0] === "Special" || KINDS[kind]![0] === "Albums" ? null : <>
      {have === "missing" && shown.length ? <p className="mb-2 text-xs text-muted">Catch them in the Hunt or find them in packs. Tap one to see where it lives.</p> : null}
      {have === "missing" && !shown.length ? <p className="py-8 text-center text-sm text-muted">You have every one of these.</p> : null}
      {variantList.length ? (
        <div className="mb-3" data-testid="sg-variants">
          <p className="mb-1.5 text-xs font-medium text-muted">Your variants</p>
          <div className="flex flex-wrap gap-2">
            {variantList.map(([vid, n]) => (
              <button key={vid} type="button" onClick={() => setZoomVariant(vid)} className="relative" aria-label={`${nameWithVariant(vid)}, you have ${n}`}>
                <CardPic id={vid} width={cardW} />
                <span className="absolute top-1 right-1 rounded-full bg-black/75 px-1.5 text-[11px] font-bold text-white">×{n}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2" data-testid="sg-collection">
        {shown.map((c) => {
          const n = col?.owned[c.id] ?? 0;
          return (
            <button key={c.id} type="button" onClick={() => setZoom(c)} className="relative" aria-label={`${c.name}${n ? `, you have ${n}` : ", not yet"}`}>
              <CardPic id={c.id} width={cardW} dim={!!col && n === 0} />
              {n ? <span className="absolute top-1 right-1 rounded-full bg-black/75 px-1.5 text-[11px] font-bold text-white">×{n}</span> : null}
            </button>
          );
        })}
      </div>
      </>}
      {zoomVariant ? (
        <CardZoom id={zoomVariant} onClose={() => setZoomVariant(null)}>
          <p>
            A {VARIANTS[variantOf(zoomVariant)!].name} {cardOf(zoomVariant).name}: {VARIANTS[variantOf(zoomVariant)!].blurb.toLowerCase()} It plays like the card and is worth {VARIANTS[variantOf(zoomVariant)!].mult}×.
            {(col?.owned[zoomVariant] ?? 0) === 0 ? " This is an example: you don't have one yet." : variantOf(zoomVariant) === "gold" ? ` This is #${goldSerial(zoomVariant)} of ${GOLD_PER_CARD}.` : ""}
          </p>
          {(col?.owned[zoomVariant] ?? 0) > 0 ? (
            <button type="button" onClick={() => (setTrading(zoomVariant), setZoomVariant(null))} className="mt-3 h-11 rounded-full bg-white px-5 font-medium text-black" data-testid="sg-trade-card">
              Trade it to a friend
            </button>
          ) : null}
        </CardZoom>
      ) : null}
      {zoom ? (
        <CardZoom id={zoom.id} onClose={() => setZoom(null)}>
          <p>{where(zoom.id)}</p>
          {(col?.owned[zoom.id] ?? 0) > 0 ? (
            <button type="button" onClick={() => (setTrading(zoom.id), setZoom(null))} className="mt-3 h-11 rounded-full bg-white px-5 font-medium text-black" data-testid="sg-trade-card">
              Trade it to a friend
            </button>
          ) : null}
        </CardZoom>
      ) : null}
      {trading ? <TradeStarter card={trading} onClose={() => setTrading(null)} /> : null}
    </div>
  );
}

const fieldOf = (id: string) => {
  const c = cardOf(id);
  return c.type === "cryptid" ? (c.field ?? null) : null;
};
const SKY_WORDS: Record<string, string> = { fog: "foggy", rain: "rainy", storm: "stormy", snow: "snowy", wind: "windy", moon: "moonlit", clear: "clear" };

/** Collection goals: done ones first (with their titles), then the closest to done. */
function Goals({ goals }: { goals: Collection["goals"] }) {
  const [all, setAll] = useState(false);
  const sorted = [...goals].sort((a, b) => Number(b.done) - Number(a.done) || b.have / b.need - a.have / a.need);
  const done = goals.filter((g) => g.done);
  const list = all ? sorted : sorted.slice(0, done.length + 4);
  return (
    <div className="mt-3 w-full max-w-sm rounded-xl bg-elevated p-3 text-left text-sm" data-testid="sg-goals">
      <p className="font-medium">Collection goals</p>
      <p className="text-muted">Each one met is a pack, and a title. {done.length ? `Your titles: ${done.map((g) => g.title).join(", ")}.` : ""}</p>
      <ul className="mt-2 space-y-2">
        {list.map((g) => (
          <li key={g.id} data-testid="sg-goal">
            <div className="flex items-baseline justify-between gap-2">
              <span className={g.done ? "font-medium" : ""}>{g.name}</span>
              <span className="shrink-0 text-xs text-muted">{g.done ? "Done" : `${g.have} of ${g.need}`}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/10">
              <div className="h-full rounded-full" style={{ width: `${Math.round((100 * g.have) / g.need)}%`, background: g.done ? "#2d4b37" : "#a38b4f" }} />
            </div>
          </li>
        ))}
      </ul>
      <CardBacks goals={goals} />
      {sorted.length > list.length || all ? (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 text-xs font-medium underline">
          {all ? "Show fewer" : `All ${goals.length} goals`}
        </button>
      ) : null}
    </div>
  );
}

/** Card backs: one for everyone, the rest earned with goals. Only you see yours. */
function CardBacks({ goals }: { goals: Collection["goals"] }) {
  const mine = useCardBack();
  const [peek, setPeek] = useState<(typeof CARD_BACKS)[number] | null>(null);
  const [champ, setChamp] = useState(false);
  useEffect(() => {
    void import("@/lib/sightings/ladder")
      .then((m) => m.monthLadder())
      .then((r) => setChamp(r.champion))
      .catch(() => {});
  }, []);
  const met = new Set([...goals.filter((g) => g.done).map((g) => g.id), ...(champ ? ["ladder:champion"] : [])]);
  const goalName = (id: string) => (id === "ladder:champion" ? "Top the monthly ladder" : (goals.find((g) => g.id === id)?.name ?? ""));
  const isOpen = (b: (typeof CARD_BACKS)[number]) => !b.goal || met.has(b.goal);
  return (
    <div className="mt-3" data-testid="sg-backs">
      <p className="font-medium">Card backs</p>
      <p className="text-xs text-muted">Earned with goals. Yours shows on your packs and your face-down cards. Tap one to see it.</p>
      <div className="mt-2 flex items-start gap-2 overflow-x-auto pb-1">
        {CARD_BACKS.map((b) => (
          <button key={b.id} type="button" onClick={() => setPeek(b)} className="w-14 shrink-0 text-center" aria-pressed={mine === b.id} aria-label={`See the ${b.name} back`} data-testid="sg-back">
            <span className={"block rounded-[7px] p-0.5 " + (mine === b.id ? "ring-2 ring-ink" : "")}>
              <CardPic id={`back~${b.id}`} width={46} dim={!isOpen(b)} />
            </span>
            <span className="mt-0.5 line-clamp-3 block h-[3.75em] text-[10px] leading-[1.25em] text-muted">{isOpen(b) ? b.name : goalName(b.goal!)}</span>
          </button>
        ))}
      </div>
      {peek ? (
        <CardZoom id={`back~${peek.id}`} onClose={() => setPeek(null)}>
          <p className="font-medium">{peek.name}</p>
          <p className="mt-1">{!peek.goal ? "Everyone's back." : isOpen(peek) ? `Earned: ${goalName(peek.goal)}.` : `To earn it: ${goalName(peek.goal)}.`}</p>
          {isOpen(peek) ? (
            <button type="button" disabled={mine === peek.id} onClick={() => (chooseCardBack(peek.id), setPeek(null))} className="mt-3 h-11 rounded-full bg-white px-5 font-medium text-black disabled:opacity-50" data-testid="sg-back-use">
              {mine === peek.id ? "Your back" : "Use this back"}
            </button>
          ) : null}
        </CardZoom>
      ) : null}
    </div>
  );
}

/** The season and trip variants that can turn up in packs this month (the real month). */
function InPacksNow() {
  const month = new Date().getMonth() + 1;
  const season = seasonOfMonth(month);
  const now = CARDS.filter((c) => c.type === "cryptid" && ((c.field?.kind === "season" && c.field.season === season) || (c.field?.kind === "trip" && c.field.months.includes(month))));
  const monthName = new Date().toLocaleString("en-US", { month: "long" });
  const [zoom, setZoom] = useState<Card | null>(null);
  return (
    <div className="mt-6 w-full max-w-sm rounded-xl bg-elevated p-3 text-left text-sm" data-testid="sg-in-packs-now">
      <p className="font-medium">In packs this {monthName}</p>
      <p className="text-xs text-muted">These only turn up in their season or on their trip. Open a pack in a trip's state for a better chance at it.</p>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {now.map((c) => (
          <button key={c.id} type="button" onClick={() => setZoom(c)} className="w-16 shrink-0 text-center" aria-label={`See ${c.name}`}>
            <CardPic id={c.id} width={64} label={c.name} />
            <p className="mt-0.5 text-[10px] leading-tight text-muted">{c.type === "cryptid" && c.field?.kind === "trip" ? c.field.states.join(", ") : SEASONS[season].name}</p>
          </button>
        ))}
      </div>
      {zoom ? (
        <CardZoom id={zoom.id} onClose={() => setZoom(null)}>
          <p>{zoom.type === "cryptid" && zoom.field ? `${fieldText(zoom.field).name}: ${fieldText(zoom.field).text}` : null}</p>
        </CardZoom>
      ) : null}
    </div>
  );
}

/** The exact odds of a pack, shown in full. */
/**
 * The Special category: every rare look you have (Shimmer, Night Vision, Field Photo, Gold Cast), then
 * the field variants by kind (weather, season, migration, stray), each with how to get it.
 */
/**
 * Albums: a page for each region, a slot for each of its cryptids. Fill a page and it gets the region's
 * stamp (and the region's collection goal, a pack).
 */
function Albums({ col, onZoom }: { col: Collection | null; onZoom: (c: Card) => void }) {
  const regions = Object.keys(REGIONS) as Region[];
  const [r, setR] = useState<Region>(regions[0]!);
  const owned = (id: string) => (col?.owned[id] ?? 0) > 0;
  const page = (x: Region) => CARDS.filter((c): c is CryptidCard => c.type === "cryptid" && !c.of && regionsOf(c).includes(x)).sort((a, b) => a.no - b.no);
  const cards = page(r);
  const have = cards.filter((c) => owned(c.id)).length;
  const full = have === cards.length && cards.length > 0;
  const w = Math.floor((Math.min(typeof window !== "undefined" ? window.innerWidth : 390, 640) - 32 - 3 * 8) / 4);
  return (
    <div data-testid="sg-albums">
      <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {regions.map((x) => {
          const c = page(x);
          const done = c.length > 0 && c.every((k) => owned(k.id));
          return (
            <button key={x} type="button" onClick={() => setR(x)} aria-pressed={r === x} className={"h-8 shrink-0 rounded-full border px-3 text-xs whitespace-nowrap " + (r === x ? "border-ink bg-ink text-bg" : "border-line text-muted")}>
              {done ? "★ " : ""}
              {REGIONS[x].name.replace(/^the /, "")}
            </button>
          );
        })}
      </div>
      <div className="relative rounded-2xl border border-line bg-[#efe4c8] p-3 text-[#2b2118] shadow-inner" data-testid="sg-album-page">
        <p className="font-serif text-2xl leading-tight capitalize">{REGIONS[r].name.replace(/^the /, "")}</p>
        <p className="text-xs opacity-70">
          {have} of {cards.length} · {REGIONS[r].states.join(" ")}
        </p>
        {full ? (
          <span aria-label={`Stamped: every cryptid of ${REGIONS[r].name}`} className="pointer-events-none absolute top-2 right-3 grid size-20 rotate-[-12deg] place-items-center rounded-full border-[3px] border-double border-[#8b2f2a] text-center font-serif text-[10px] leading-tight font-semibold text-[#8b2f2a] opacity-85" data-testid="sg-album-stamp">
            COMPLETE
            <br />
            {REGIONS[r].states.slice(0, 3).join(" · ")}
          </span>
        ) : null}
        <div className="mt-3 grid grid-cols-4 gap-2">
          {cards.map((c) =>
            owned(c.id) ? (
              <button key={c.id} type="button" onClick={() => onZoom(c)} aria-label={c.name}>
                <CardPic id={c.id} width={w} />
              </button>
            ) : (
              <button key={c.id} type="button" onClick={() => onZoom(c)} aria-label={`${c.name}: not yet`} className="grid place-items-center rounded-[6%/4.3%] border border-dashed border-[#2b2118]/30 text-center text-[10px] leading-tight opacity-70" style={{ width: w, height: w * 1.4 }}>
                <span className="px-1">
                  No. {c.no}
                  <br />
                  {c.name}
                </span>
              </button>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

/** One example of each print, for people who don't have one yet. */
const SAMPLES: Record<(typeof VARIANT_IDS)[number], string[]> = (() => {
  // A spread of cards for each print: different tiers and kinds, the same every visit.
  const pick = (test: (c: Card) => boolean, n: number) => {
    const all = CARDS.filter(test);
    return Array.from({ length: Math.min(n, all.length) }, (_, k) => all[Math.floor((k * all.length) / n)]!.id);
  };
  const cry = (r: string) => (c: Card) => c.type === "cryptid" && !c.of && c.rarity === r;
  return {
    shimmer: [...pick(cry("common"), 1), ...pick(cry("uncommon"), 1), ...pick(cry("rare"), 1), ...pick((c) => c.type === "gear", 1), ...pick((c) => c.type === "weather", 1), ...pick(cry("legendary"), 1)].map((id) => `${id}~shimmer`),
    nightvision: [...pick(cry("common"), 2), ...pick(cry("rare"), 2), ...pick(cry("legendary"), 2)].map((id) => `${id}~nightvision`),
    photo: [...pick((c) => cry("rare")(c) && photoOk(c), 2), ...pick((c) => cry("ultra")(c) && photoOk(c), 2), ...pick((c) => cry("legendary")(c) && photoOk(c), 2)].map((id) => `${id}~photo`),
    gold: [...pick((c) => cry("ultra")(c) && goldOk(c), 3), ...pick((c) => cry("legendary")(c) && goldOk(c), 3)].map((id, k) => `${id}~gold~${[3, 11, 1, 25, 7, 18][k] ?? 1}`),
  } as Record<(typeof VARIANT_IDS)[number], string[]>;
})();

function SpecialCards({ col, have, cardW, onZoom, onZoomVariant }: { col: Collection | null; have: "all" | "yours" | "missing"; cardW: number; onZoom: (c: Card) => void; onZoomVariant: (id: string) => void }) {
  const owned = (id: string) => col?.owned[id] ?? 0;
  const prints = VARIANT_IDS.map((v) => ({ v, ids: Object.entries(col?.owned ?? {}).filter(([id, n]) => n > 0 && variantOf(id) === v).map(([id]) => id) }));
  const how: Record<string, string> = {
    shimmer: `${Math.round(VARIANTS.shimmer.odds * 100)}% of any card in a pack.`,
    nightvision: `${Math.round(VARIANTS.nightvision.odds * 1000) / 10}% of cryptids in packs, or catch one in the Hunt between 8pm and 5am.`,
    photo: `${Math.round(VARIANTS.photo.odds * 100)}% of Rare-and-up cryptids that have full art, in a pack's last slot.`,
    gold: `1 in ${Math.round(1 / VARIANTS.gold.odds)} packs, in the last slot.`,
  };
  const fields: [string, string, (c: Card) => boolean][] = [
    ["Weather variants", "Strongest under their Sky. More likely in packs when the real weather where you are matches.", (c) => c.type === "cryptid" && c.field?.kind === "weather"],
    ["Season variants", "Strongest in their real months, and only in packs then.", (c) => c.type === "cryptid" && c.field?.kind === "season"],
    ["Migration variants", "On their real trips. In packs during the trip, or catch the cryptid in the Hunt while it's away.", (c) => c.type === "cryptid" && c.field?.kind === "trip"],
    ["Strays", "Far from home, any time of year. Rarer in packs.", (c) => c.type === "cryptid" && c.field?.kind === "stray"],
  ];
  return (
    <div data-testid="sg-special">
      {have !== "missing" ? (
        <>
          <p className="mb-1 font-serif text-lg">Print variants</p>
          {prints.map(({ v, ids }) => (
            <div key={v} className="mb-3" data-testid={`sg-special-${v}`}>
              <p className="text-sm font-medium">
                {VARIANTS[v].name} <span className="font-normal text-muted">· you have {ids.length}</span>
              </p>
              <p className="mb-1.5 text-xs text-muted">{VARIANTS[v].blurb} {how[v]}</p>
              <p className="mb-1 text-xs text-muted">Examples. Tap one to see it big.</p>
              <div className="-mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1" data-testid={`sg-special-sample-${v}`}>
                {SAMPLES[v].map((id) => (
                  <button key={id} type="button" onClick={() => onZoomVariant(id)} className="shrink-0" aria-label={`See an example: ${nameWithVariant(id)}`}>
                    <CardPic id={id} width={Math.round(cardW * 0.85)} />
                  </button>
                ))}
              </div>
              {ids.length ? <p className="mb-1 text-xs font-medium">Yours</p> : null}
              {ids.length ? (
                <div className="flex flex-wrap gap-2">
                  {ids.map((id) => (
                    <button key={id} type="button" onClick={() => onZoomVariant(id)} className="relative" aria-label={`${nameWithVariant(id)}, you have ${owned(id)}`}>
                      <CardPic id={id} width={cardW} />
                      {owned(id) > 1 ? <span className="absolute top-1 right-1 rounded-full bg-black/75 px-1.5 text-[11px] font-bold text-white">×{owned(id)}</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </>
      ) : null}
      {fields.map(([title, note, test]) => {
        const all = SET.filter(test);
        const shown = all.filter((c) => have === "all" || (have === "yours") === owned(c.id) > 0);
        return (
          <div key={title} className="mb-4">
            <p className="font-serif text-lg">
              {title} <span className="font-sans text-sm text-muted">{all.filter((c) => owned(c.id) > 0).length} of {all.length}</span>
            </p>
            <p className="mb-1.5 text-xs text-muted">{note}</p>
            <div className="flex flex-wrap gap-2">
              {shown.map((c) => (
                <button key={c.id} type="button" onClick={() => onZoom(c)} className="relative" aria-label={`${c.name}${owned(c.id) ? `, you have ${owned(c.id)}` : ", not yet"}`}>
                  <CardPic id={c.id} width={cardW} dim={!!col && !owned(c.id)} />
                  {owned(c.id) ? <span className="absolute top-1 right-1 rounded-full bg-black/75 px-1.5 text-[11px] font-bold text-white">×{owned(c.id)}</span> : null}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PackOdds() {
  const sacredOn = useSacredOn();
  const { sacred, legendary, ultra } = PACK_ODDS;
  const rare = 1 - sacred - legendary - ultra;
  const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
  const slot: [string, number][] = [
    ["Rare", rare],
    ["Ultra Rare", ultra],
    ["Legendary", legendary + (sacredOn ? 0 : sacred)],
    ...(sacredOn ? ([["Sacred", sacred]] as [string, number][]) : []),
  ];
  const TIER_COLOR: Record<string, string> = { Common: "#8a8170", Uncommon: "#3f6b4f", Rare: "#2f5d86", "Ultra Rare": "#6b3f86", Legendary: "#a8782a", Sacred: "#8c2f2a", Variant: "#2a8a8a" };
  const rows: { label: string; parts: [string, number][] }[] = [
    { label: "Cards 1–3", parts: [["Common", 1]] },
    { label: "Card 4", parts: [["Uncommon", 1 - FIELD_ODDS.base], ["Variant", FIELD_ODDS.base]] },
    { label: "Card 5", parts: slot },
  ];
  const looks: [string, string][] = [
    [VARIANTS.shimmer.name, `${pct(VARIANTS.shimmer.odds)} of any card`],
    [VARIANTS.nightvision.name, `${pct(VARIANTS.nightvision.odds)} of cryptids`],
    [VARIANTS.photo.name, `${pct(VARIANTS.photo.odds)} of card 5, with full art`],
    [VARIANTS.gold.name, `1 in ${Math.round(1 / VARIANTS.gold.odds)} on card 5, ${GOLD_PER_CARD} of each ever`],
  ];
  return (
    <div className="mt-6 w-full max-w-sm rounded-xl bg-elevated p-3 text-left text-sm" data-testid="sg-pack-odds">
      <p className="font-medium">What's in a pack</p>
      <div className="mt-2 space-y-2.5">
        {rows.map((r) => (
          <div key={r.label}>
            <p className="text-xs text-muted">{r.label}</p>
            <div className="mt-1 flex h-3 overflow-hidden rounded-full" role="img" aria-label={`${r.label}: ${r.parts.map(([t, n]) => `${t} ${pct(n)}`).join(", ")}`}>
              {r.parts.map(([t, n]) => (
                <span key={t} style={{ width: `${n * 100}%`, background: TIER_COLOR[t] }} />
              ))}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
              {r.parts.map(([t, n]) => (
                <span key={t} className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ background: TIER_COLOR[t] }} />
                  {t === "Variant" ? "Weather, season or trip variant" : t} {pct(n)}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        Card 4 is a variant 1 in {Math.round(1 / FIELD_ODDS.base)}, or 1 in {Math.round(1 / FIELD_ODDS.matched)} when the real weather where you open it matches one. Season variants come only in their season, trips only in their months (more often in the state they visit). Strays come any time, half as often.
      </p>
      <p className="mt-3 font-medium">Rare looks</p>
      <ul className="mt-1 space-y-0.5 text-xs">
        {looks.map(([n, t]) => (
          <li key={n} className="flex justify-between gap-2">
            <span>{n}</span>
            <span className="text-right text-muted">{t}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">Rare looks play exactly like the card and sell for more.</p>
    </div>
  );
}

function PacksTab({ col, onOpened }: { col: Collection | null; onOpened: () => void }) {
  const [opening, setOpening] = useState<string[] | null>(null);
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [skyNote, setSkyNote] = useState<string | null>(null);
  const { cardW } = useColumns();
  async function open() {
    setBusy(true);
    setNote(null);
    try {
      const { openPack } = await import("@/lib/sightings/collection");
      // Where you are, if the phone says quickly: the real weather shapes the pack a little.
      const at = await new Promise<{ lat: number; lon: number } | null>((resolve) => {
        if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
        const t = window.setTimeout(() => resolve(null), 2500);
        navigator.geolocation.getCurrentPosition(
          (p) => {
            window.clearTimeout(t);
            resolve({ lat: p.coords.latitude, lon: p.coords.longitude });
          },
          () => {
            window.clearTimeout(t);
            resolve(null);
          },
          { maximumAge: 15 * 60_000, timeout: 2500 },
        );
      });
      const { cards, sky } = await openPack({ data: at ?? {} });
      setSkyNote(sky && sky !== "clear" ? `It's ${SKY_WORDS[sky]} where you are: ${SKY_WORDS[sky]} cryptids turned up more.` : null);
      setOpening(cards);
      setShown(0);
      onOpened();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't open it.");
    } finally {
      setBusy(false);
    }
  }
  const left = col?.packs.left ?? 0;
  const [gold, setGold] = useState<string | null>(null);
  // Turn one card: a chime, and a Gold Cast gets its own moment.
  const turn = (i: number) => {
    if (!opening || i < shown) return;
    const id = opening[i]!;
    setShown((s) => Math.max(s, i + 1));
    chime(id);
    if (variantOf(id) === "gold") setGold(id);
  };
  const turnAll = () => {
    if (!opening) return;
    const best = opening.slice(shown).sort((a, b) => Number(variantOf(b) === "gold") - Number(variantOf(a) === "gold"))[0];
    setShown(opening.length);
    if (best) chime(best);
    const g = opening.slice(shown).find((id) => variantOf(id) === "gold");
    if (g) setGold(g);
  };
  return (
    <div className="px-4">
      {gold ? <GoldReveal id={gold} onDone={() => setGold(null)} /> : null}
      {opening ? (
        <div className="flex flex-col items-center" data-testid="sg-pack">
          <p className="font-serif text-xl">{shown < opening.length ? "Tap to turn each card" : "Your pack"}</p>
          {skyNote ? <p className="mt-1 text-center text-xs text-muted" data-testid="sg-sky-note">{skyNote}</p> : null}
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {opening.map((id, i) => (
              <div key={i} className="flex flex-col items-center">
                <PackCard id={id} up={i < shown} width={Math.min(cardW * 1.25, 150)} onTurn={() => turn(i)} />
                {i < shown && variantOf(id) ? <span className={"mt-1 block text-xs font-semibold tracking-wide " + (variantOf(id) === "gold" ? "text-[#9a7420]" : "text-[#2a6f86]")} data-testid="sg-variant-pulled">{variantOf(id) === "gold" ? `Gold Cast #${goldSerial(id)} of ${GOLD_PER_CARD}!` : `${VARIANTS[variantOf(id)!].name}!`}</span> : null}
                {i < shown && !variantOf(id) && fieldOf(id) ? <span className="mt-1 block text-xs font-semibold tracking-wide text-[#2a6f86]" data-testid="sg-field-pulled">{({ weather: "Weather variant!", season: "Season variant!", trip: "Migration variant!", stray: "A stray!" } as const)[fieldOf(id)!.kind]}</span> : null}
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            {shown < opening.length ? (
              <button type="button" onClick={() => turnAll()} className="h-10 rounded-full border border-line px-4 text-sm">
                Turn them all
              </button>
            ) : (
              <button type="button" onClick={() => setOpening(null)} className="h-10 rounded-full bg-ink px-5 text-sm text-bg">
                Done
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center text-center">
          <div className="relative mt-2" style={{ width: 150, height: 210 }}>
            {left > 1 ? (
              <span className="absolute top-2 left-2 rotate-3 opacity-80">
                <CardPic id="back" width={150} />
              </span>
            ) : null}
            <span className="absolute inset-0">
              <CardPic id="back" width={150} />
            </span>
          </div>
          <p className="mt-4 font-serif text-2xl">{left ? `${left} pack${left === 1 ? "" : "s"} to open` : "No packs right now"}</p>
          <p className="mt-1 max-w-sm text-sm text-muted">Five cards a pack: three Commons, an Uncommon, and a Rare that might turn out Ultra Rare, Legendary or Sacred.</p>
          <button type="button" disabled={!left || busy} onClick={() => void open()} className="mt-4 h-12 rounded-full bg-[#1d3024] px-8 font-medium text-[#e7cf8f] disabled:opacity-40" data-testid="sg-open-pack">
            {busy ? "Opening…" : "Open a pack"}
          </button>
          {note ? <p className="mt-2 text-sm text-[#a23a2c]">{note}</p> : null}
          <InPacksNow />
          <PackOdds />
          {col?.goals?.length ? <Goals goals={col.goals} /> : null}
          <div className="mt-3 w-full max-w-sm rounded-xl bg-elevated p-3 text-left text-sm">
            <p className="font-medium">How you earn packs</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">
              <li>3 to start with.</li>
              <li>One for each state you've collected a county in ({col?.packs.states ?? 0} so far).</li>
              <li>
                One for every {COUNTIES_PER_PACK} counties ({col?.packs.counties ?? 0} so far; {col?.packs.nextIn ?? COUNTIES_PER_PACK} more for the next).
              </li>
              <li>Your first win against each computer opponent ({col?.packs.bonus.solo ?? 0} of 3 so far).</li>
              <li>
                One for every {WINS_PER_PACK} wins against friends ({col?.packs.bonus.wins ?? 0} win{col?.packs.bonus.wins === 1 ? "" : "s"} so far).
              </li>
              <li>Each collection goal you meet ({col?.packs.bonus.goals ?? 0} so far).</li>
              <li>Buy one in the Market, with Bounty Bucks from the Hunt.</li>
              <li>And every cryptid you catch in the Hunt is a card of its own.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function DecksTab({ col, onSaved }: { col: Collection | null; onSaved: () => void }) {
  const [editing, setEditing] = useState<{ id: string | null; name: string; cards: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [codeNote, setCodeNote] = useState<string | null>(null);
  const share = async (name: string, cards: string[]) => {
    const text = `${name}: ${deckCode(cards)}`;
    try {
      if (navigator.share) await navigator.share({ text: `A Sightings deck, ${text}` });
      else {
        await navigator.clipboard.writeText(text);
        setCodeNote(`Copied the code for ${name}.`);
      }
    } catch {
      /* closed the share sheet */
    }
  };
  const fromCode = () => {
    const r = fromDeckCode(code);
    if ("error" in r) return setCodeNote(r.error);
    const missing = r.cards.filter((id, i) => r.cards.indexOf(id) === i && (col?.owned[id] ?? 0) < r.cards.filter((x) => x === id).length).length;
    setCodeNote(missing ? `You're short of ${missing} of its cards: they show faded. Open play with friends allows any cards.` : null);
    setCode("");
    const named = code.match(/^(?:A Sightings deck, )?(.+?):\s*SG1-/i)?.[1]?.trim();
    setEditing({ id: null, name: (named || "A shared deck").slice(0, 40), cards: r.cards });
  };
  if (editing) return <DeckBuilder col={col} start={editing} onDone={() => setEditing(null)} onSaved={onSaved} />;
  const faceOf = (cards: string[]) => [...cards].map(cardOf).filter((c) => c.type === "cryptid").sort((a, b) => b.cost - a.cost)[0]?.id ?? "back";
  return (
    <div className="px-4">
      <button type="button" onClick={() => setEditing({ id: null, name: "My deck", cards: [] })} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm text-bg" data-testid="sg-new-deck">
        <Plus className="size-4" /> Build a deck
      </button>
      <div className="mt-3 flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Paste a deck code (SG1-…)" aria-label="Deck code" className="h-10 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm" data-testid="sg-deck-code" />
        <button type="button" disabled={!code.trim()} onClick={fromCode} className="h-10 rounded-full border border-line px-4 text-sm disabled:opacity-40" data-testid="sg-deck-code-add">
          Add
        </button>
      </div>
      {codeNote ? <p className="mt-1 text-xs text-muted" data-testid="sg-deck-code-note">{codeNote}</p> : null}
      <p className="mt-4 mb-1 text-xs tracking-wide text-faint uppercase">Starter decks (everyone has these)</p>
      {STARTERS.map((s) => (
        <button key={s.id} type="button" onClick={() => setEditing({ id: null, name: `${s.name} (mine)`, cards: [...s.cards] })} className="mb-2 flex w-full items-center gap-3 rounded-xl border border-line p-2 text-left">
          <CardPic id={faceOf(s.cards)} width={48} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{s.name}</span>
            <span className="block text-xs text-muted">{s.blurb}</span>
          </span>
          <span className="text-xs text-muted">Copy & edit</span>
        </button>
      ))}
      <p className="mt-4 mb-1 text-xs tracking-wide text-faint uppercase">Your decks</p>
      {col?.decks.length ? (
        col.decks.map((d) => (
          <div key={d.id} className="mb-2 flex w-full items-center gap-3 rounded-xl border border-line p-2">
            <button type="button" onClick={() => setEditing({ id: d.id, name: d.name, cards: [...d.cards] })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <CardPic id={faceOf(d.cards)} width={48} />
              <span className="block truncate font-medium">{d.name}</span>
            </button>
            <button type="button" onClick={() => void share(d.name, d.cards)} aria-label={`Share ${d.name}`} className="grid size-10 shrink-0 place-items-center rounded-full bg-elevated" data-testid="sg-deck-share">
              <Share2 className="size-4" />
            </button>
          </div>
        ))
      ) : (
        <p className="text-sm text-muted">None yet. Start from a starter, or build one from scratch.</p>
      )}
    </div>
  );
}

/** Cryptid types, as players say them (with each one's trait on the card). */
const BODY_LABEL: Record<Body, string> = { biped: "Bipeds", beast: "Beasts", hound: "Hounds", serpent: "Serpents", winged: "Winged", small: "Small", glow: "Glowing", hopper: "Hoppers" };

/** Is a season or trip variant in its months right now? (null: it doesn't depend on the month.) */
function timely(c: Card): boolean | null {
  if (c.type !== "cryptid" || !c.field) return null;
  const month = new Date().getMonth() + 1;
  if (c.field.kind === "season") return seasonOfMonth(month) === c.field.season;
  if (c.field.kind === "trip") return c.field.months.includes(month);
  return null;
}

function DeckBuilder({ col, start, onDone, onSaved }: { col: Collection | null; start: { id: string | null; name: string; cards: string[] }; onDone: () => void; onSaved: () => void }) {
  const [name, setName] = useState(start.name);
  const [cards, setCards] = useState<string[]>(start.cards);
  const [kind, setKind] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const { cardW } = useColumns();
  const count = useMemo(() => {
    const m = new Map<string, number>();
    for (const id of cards) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [cards]);
  const owned = (id: string) => col?.owned[id] ?? 0;
  const max = (c: Card) => Math.min(isLegend(c) ? 1 : 2, owned(c.id));
  const problem = deckProblem(cards);
  const cryptids = cards.filter((id) => cardOf(id).type === "cryptid").length;
  async function save() {
    setBusy(true);
    setNote(null);
    try {
      const { saveDeck } = await import("@/lib/sightings/collection");
      await saveDeck({ data: { id: start.id, name, cards } });
      onSaved();
      onDone();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't save it.");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!start.id) return onDone();
    setBusy(true);
    try {
      const { deleteDeck } = await import("@/lib/sightings/collection");
      await deleteDeck({ data: { id: start.id } });
      onSaved();
      onDone();
    } finally {
      setBusy(false);
    }
  }
  const sacredOn = useSacredOn();
  const [q, setQ] = useState("");
  const [body, setBody] = useState<Body | null>(null);
  const [sort, setSort] = useState<"no" | "cost" | "power" | "name">("no");
  const pool = CARDS.filter(
    (c) =>
      KINDS[kind]![1](c) &&
      owned(c.id) > 0 &&
      (sacredOn || !isSacred(c.id)) &&
      (!body || (c.type === "cryptid" && c.body === body)) &&
      (!q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase())),
  ).sort((a, b) => {
    const pw = (c: Card) => (c.type === "cryptid" ? c.power : -1);
    if (sort === "cost") return a.cost - b.cost || a.no - b.no;
    if (sort === "power") return pw(b) - pw(a) || a.no - b.no;
    if (sort === "name") return a.name.localeCompare(b.name);
    return a.no - b.no;
  });
  // The deck's cost curve: how many cards at each cost (6 means 6 and up).
  const curve = [0, 1, 2, 3, 4, 5, 6].map((n) => cards.filter((id) => Math.min(6, cardOf(id).cost) === n).length);
  const tallest = Math.max(1, ...curve);
  return (
    <div className="px-4" data-testid="sg-builder">
      <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} aria-label="Deck name" className="h-11 w-full rounded-lg border border-line bg-bg px-3 font-serif text-lg outline-none" />
      <div className="sticky top-0 z-10 -mx-4 mt-2 flex items-center gap-2 bg-bg px-4 py-2">
        <span className={"text-sm font-medium " + (cards.length === DECK_SIZE ? "text-[#2d4b37]" : "")} data-testid="sg-deck-count">
          {cards.length}/{DECK_SIZE}
        </span>
        <span className="flex-1 truncate text-xs text-muted">{cards.length === DECK_SIZE && problem ? problem : `${cryptids} cryptids, ${cards.length - cryptids} others`}</span>
        <button type="button" onClick={onDone} className="h-9 rounded-full border border-line px-3 text-sm">
          Cancel
        </button>
        <button type="button" disabled={!!problem || busy} onClick={() => void save()} className="h-9 rounded-full bg-ink px-4 text-sm text-bg disabled:opacity-40" data-testid="sg-save-deck">
          Save
        </button>
      </div>
      {note ? <p className="mb-2 text-sm text-[#a23a2c]">{note}</p> : null}
      <p className="text-xs text-muted">Cards by Lure cost</p>
      <div className="mb-2 flex items-end gap-1.5" aria-label={`Cost curve: ${curve.map((n, c) => `${n} at ${c === 6 ? "6+" : c}`).join(", ")}`} data-testid="sg-curve">
        {curve.map((n, c) => (
          <div key={c} className="flex flex-1 flex-col items-center">
            <span className="text-[10px] text-muted">{n || ""}</span>
            <div className="w-full rounded-t bg-[#a38b4f]" style={{ height: 4 + (n / tallest) * 36, opacity: n ? 1 : 0.25 }} />
            <span className="mt-0.5 text-[10px] text-muted">{c === 6 ? "6+" : c}</span>
          </div>
        ))}
      </div>
      <div className="mb-2 flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search cards by name" className="h-10 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm" data-testid="sg-builder-search" />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort cards" className="h-10 rounded-full border border-line bg-surface px-3 text-sm" data-testid="sg-builder-sort">
          <option value="no">Set order</option>
          <option value="cost">Cost</option>
          <option value="power">Power</option>
          <option value="name">Name</option>
        </select>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Cryptid type">
        {(Object.keys(TRAITS) as Body[]).map((b) => (
          <button key={b} type="button" onClick={() => setBody(body === b ? null : b)} aria-pressed={body === b} className={"h-8 shrink-0 rounded-full border px-3 text-xs " + (body === b ? "border-ink bg-ink text-bg" : "border-line text-muted")} title={TRAITS[b].text}>
            {BODY_LABEL[b]}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-2">
        {KINDS.map(([label], i) => (
          <button key={label} type="button" onClick={() => setKind(i)} className={"h-8 shrink-0 rounded-full px-3 text-xs " + (kind === i ? "bg-elevated font-medium text-ink" : "text-muted")}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {pool.map((c) => {
          const n = count.get(c.id) ?? 0;
          return (
            <div key={c.id} className="relative" style={{ width: cardW }}>
              <button type="button" onClick={() => setZoom(c.id)} aria-label={c.name}>
                <CardPic id={c.id} width={cardW} dim={n === 0} />
              </button>
              {timely(c) !== null ? (
                <span className={"pointer-events-none absolute top-1 left-1 rounded-full px-1.5 text-[10px] font-semibold text-white " + (timely(c) ? "bg-[#2d4b37]" : "bg-[#8a3b2c]")} data-testid="sg-timely">
                  {timely(c) ? "In season" : "Out of season"}
                </span>
              ) : null}
              <div className="mt-1 flex items-center justify-between">
                <button type="button" aria-label={`One less ${c.name}`} disabled={!n} onClick={() => setCards((cs) => {
                  const i = cs.lastIndexOf(c.id);
                  return i < 0 ? cs : [...cs.slice(0, i), ...cs.slice(i + 1)];
                })} className="grid size-8 place-items-center rounded-full border border-line disabled:opacity-30">
                  <Minus className="size-4" />
                </button>
                <span className="text-sm font-medium">{n}</span>
                <button type="button" aria-label={`One more ${c.name}`} disabled={n >= max(c) || cards.length >= DECK_SIZE} onClick={() => setCards((cs) => [...cs, c.id])} className="grid size-8 place-items-center rounded-full border border-line disabled:opacity-30">
                  <Plus className="size-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {start.id ? (
        <button type="button" disabled={busy} onClick={() => void remove()} className="mt-6 h-10 w-full rounded-full border border-line text-sm text-[#a23a2c]">
          Delete this deck
        </button>
      ) : null}
      {zoom ? <CardZoom id={zoom} onClose={() => setZoom(null)} /> : null}
    </div>
  );
}

function RulesTab() {
  const [which, setWhich] = useState<"guide" | "rules">("guide");
  const [lead, ...sections] = GUIDE;
  return (
    <div className="mx-auto max-w-prose px-5" data-testid="sg-rules">
      <div className="mb-4 flex gap-1 rounded-full bg-[#efe6d2] p-1 text-sm" role="tablist">
        {(
          [
            ["guide", "New to card games?"],
            ["rules", "Quick rules"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={which === id} onClick={() => setWhich(id)} className={`h-9 flex-1 rounded-full ${which === id ? "bg-ink text-bg" : "text-muted"}`}>
            {label}
          </button>
        ))}
      </div>
      {which === "guide" ? (
        <div data-testid="sg-guide">
          <h3 className="font-serif text-2xl">A beginner's guide</h3>
          {lead ? <GuideBlocks blocks={lead.blocks} /> : null}
          <div className="mt-4 space-y-2">
            {sections.map((section, i) => (
              <details key={section.title} open={i === 0} className="group rounded-2xl border border-line bg-white/60 px-4 py-2">
                <summary className="cursor-pointer list-none py-1 font-serif text-lg">
                  <span className="mr-2 inline-block text-muted transition-transform group-open:rotate-90">›</span>
                  {section.title}
                </summary>
                <div className="pb-2">
                  <GuideBlocks blocks={section.blocks} />
                </div>
              </details>
            ))}
          </div>
        </div>
      ) : (
        RULES.map((section) => (
          <section key={section.title} className="mb-4">
            <h3 className="font-serif text-xl">{section.title}</h3>
            {section.body.map((p, i) => (
              <p key={i} className="mt-1.5 text-[15px] leading-relaxed">
                {p}
              </p>
            ))}
          </section>
        ))
      )}
    </div>
  );
}

function PrintTab({ col }: { col: Collection | null }) {
  const [what, setWhat] = useState<string>("set");
  const [backs, setBacks] = useState(true);
  const [extras, setExtras] = useState(true);
  const [rules, setRules] = useState(true);
  const [guide, setGuide] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const decks = [...STARTERS.map((s) => ({ id: s.id, name: s.name, cards: s.cards })), ...(col?.decks ?? [])];
  const cards = what === "set" ? SET.map((c) => c.id) : what === "both" ? [...STARTERS[0]!.cards, ...STARTERS[1]!.cards] : (decks.find((d) => d.id === what)?.cards ?? []);
  const pages = Math.ceil((cards.length + (extras ? 9 : 0)) / 9) * (backs ? 2 : 1) + (rules ? PRINT_PAGES.rules : 0) + (guide ? PRINT_PAGES.guide : 0);
  async function make() {
    setNote(null);
    setProgress(0);
    try {
      const { printableCards } = await import("@/lib/sightings/print-cards");
      const blob = await printableCards({ cards, backs, extras, rules, guide, progress: setProgress });
      const { shareBlob } = await import("@/lib/share-file");
      const how = await shareBlob("sightings-cards.pdf", blob, "Sightings cards");
      setNote(how === "saved" ? "Saved. Print at actual size (100%), then cut along the marks." : "Handed to your phone: print it from there at actual size (100%).");
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setNote("Couldn't make the PDF.");
    } finally {
      setProgress(null);
    }
  }
  return (
    <div className="mx-auto max-w-md px-4" data-testid="sg-print">
      <p className="text-sm text-muted">A PDF of Letter pages: nine cards a page at real card size (2.5 × 3.5 in), with cut marks. Card stock works best.</p>
      <p className="mt-4 text-xs tracking-wide text-faint uppercase">What to print</p>
      <div className="mt-1 space-y-1">
        {[
          ["set", `The whole set (${SET.length} cards)`],
          ["both", "Both starter decks (60 cards: enough for two players)"],
          ...decks.map((d) => [d.id, `Deck: ${d.name}`]),
        ].map(([id, label]) => (
          <label key={id} className="flex items-center gap-2 text-sm">
            <input type="radio" name="sg-print" checked={what === id} onChange={() => setWhat(id!)} /> {label}
          </label>
        ))}
      </div>
      <p className="mt-4 text-xs tracking-wide text-faint uppercase">With</p>
      <label className="mt-1 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={backs} onChange={(e) => setBacks(e.target.checked)} /> Card backs (print double-sided, flip on the long edge)
      </label>
      <label className="mt-1 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={extras} onChange={(e) => setExtras(e.target.checked)} /> The 8 Haunts and the Clock & Sky card
      </label>
      <label className="mt-1 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={rules} onChange={(e) => setRules(e.target.checked)} /> The rules ({PRINT_PAGES.rules} page{PRINT_PAGES.rules === 1 ? "" : "s"})
      </label>
      <label className="mt-1 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} /> The beginner's guide ({PRINT_PAGES.guide} pages)
      </label>
      <button type="button" disabled={progress !== null || !cards.length} onClick={() => void make()} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1d3024] font-medium text-[#e7cf8f] disabled:opacity-50" data-testid="sg-make-pdf">
        <Printer className="size-4" /> {progress !== null ? `Drawing pages… ${Math.round(progress * 100)}%` : `Make the PDF (${pages} pages)`}
      </button>
      {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
      <p className="mt-4 text-xs text-muted">You'll also need something to count Proof, Lure and Wounds: coins or dice.</p>
    </div>
  );
}
