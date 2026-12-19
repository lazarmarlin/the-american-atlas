/**
 * Everything I own (Basecamp › Bag): money, shares and funds, gear, kit, food, pets, furniture, pet
 * clothes, photos, spares, the chest, what's waiting at the post office and what's up on Squatchslist,
 * in one place, with what it's worth where there's a price, and a way to each thing's own screen.
 */
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Armchair, Gift, Package, Shirt, X, type LucideIcon } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { PetPortrait } from "@/components/hunt-station";
import { hasGlyph } from "@/lib/live-glyphs";
import { useBackClose } from "@/lib/sheet-back";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { loadDen, useDen } from "@/lib/hunt-den";
import type { HuntBag } from "@/lib/hunt";
import type { OwnedExtras } from "@/lib/owned";
import type { Portfolio } from "@/lib/stocks";
import type { OwnedPhoto } from "@/lib/bounty";
import { GEAR_KINDS, GEAR_NAMES } from "@/lib/hunt-supplies";
import { INGREDIENT_NAMES, INGREDIENTS, secretById } from "@/lib/hunt-recipes";
import { KIT, ROLL, money } from "@/lib/photo-market";
import { kitLifeText } from "@/lib/kit-life";
import { brandById, type BrandId } from "@/lib/brands";
import { readSpare, spareInfo } from "@/lib/brand-events";
import { decorById, PETS, petLevel, styleByItem } from "@/lib/station";
import { priceAt, sellValue, tickerBySym } from "@/lib/exchange";
import { fundById, navAt, readUnitKey } from "@/lib/hedge-funds";
import { itemName } from "@/lib/squatch";
import { goToScreen } from "@/components/screen-tabs";

export type OwnedGo = { tab: "bag" | "craft" | "money" | "station" | "town"; view?: string; sub?: string };

type Row = { key: string; icon: ReactNode; name: string; detail?: string; n?: number; value?: number | null };

/** The game's own drawing where there is one; a plain line icon where there isn't (never an emoji). */
function art(name: string | null | undefined, Fallback: LucideIcon = Package) {
  if (name && hasGlyph(name)) return <Glyph name={name} size={32} />;
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-elevated text-muted">
      <Fallback className="size-4" strokeWidth={1.8} />
    </span>
  );
}
/** A bag or chest item's drawing (gear, an ingredient, a specialty, bait, film). */
const itemArt = (item: string) => {
  const [kind, rest = ""] = item.split(":");
  if (item === "film") return art("film-roll");
  if (kind === "gear" || kind === "ing") return art(rest);
  if (kind === "spec") return art("basket");
  if (kind === "bait") return art("bait");
  if (kind === "kit") return art(rest);
  return art(null);
};

export function EverythingOwned({ bag, onGo, onClose }: { bag: HuntBag | null; onGo: (go: OwnedGo) => void; onClose: () => void }) {
  useBackClose(onClose);
  const wallet = useWallet((s) => s.wallet);
  const den = useDen((s) => s.den);
  const [extras, setExtras] = useState<OwnedExtras | null>(null);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [stakes, setStakes] = useState<{ key: string; units: number }[]>([]);
  const [collection, setCollection] = useState<OwnedPhoto[]>([]);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    void loadWallet();
    void loadDen().catch(() => {});
    void import("@/lib/owned").then(({ myOwnedExtras }) => myOwnedExtras()).then(setExtras).catch(() => setNote("No connection: some of this needs one."));
    void import("@/lib/stocks").then(({ myPortfolio }) => myPortfolio()).then(setPortfolio).catch(() => {});
    void import("@/lib/funds").then(({ myFundStakes }) => myFundStakes()).then(setStakes).catch(() => {});
    void import("@/lib/bounty").then(({ myCollection }) => myCollection()).then(setCollection).catch(() => {});
  }, []);
  const go = (to: OwnedGo) => {
    if (to.view) goToScreen(to.tab, to.view, to.sub);
    onGo(to);
    onClose();
  };

  // Money.
  const moneyRows: Row[] = [];
  if (wallet) {
    moneyRows.push({ key: "cash", icon: art("bounty-bucks"), name: "Bounty Bucks", value: wallet.cash + (wallet.cents ?? 0) / 100 });
    moneyRows.push({ key: "film", icon: art("film-roll"), name: "Film", detail: `${wallet.film} shots`, n: Math.floor(wallet.film / ROLL), value: Math.floor(wallet.film / ROLL) * (wallet.filmSell ?? 0) });
  }
  for (const h of portfolio?.holdings ?? []) {
    const t = tickerBySym.get(h.sym);
    moneyRows.push({ key: `sh-${h.sym}`, icon: art("dividend-check"), name: t ? `${t.name} shares` : `${h.sym} shares`, detail: h.sym, n: h.shares, value: t ? h.shares * priceAt(t) : null });
  }
  for (const s of stakes) {
    const k = readUnitKey(s.key);
    const f = k ? fundById.get(k.id) : null;
    moneyRows.push({ key: `fund-${s.key}`, icon: art(k ? `fund-${k.id}` : "hedge-funds"), name: f ? f.name : "A fund", detail: `${s.units.toFixed(2)} units`, value: k ? s.units * navAt(k.id, Date.now(), k.era) : null });
  }

  // Gear and food (the bag).
  const gearRows: Row[] = GEAR_KINDS.filter((g) => (bag?.gear[g] ?? 0) > 0).map((g) => ({ key: g, icon: art(g), name: GEAR_NAMES[g], n: bag!.gear[g]!, value: (sellValue(`gear:${g}`) ?? 0) * bag!.gear[g]! }));
  const foodRows: Row[] = [
    ...INGREDIENTS.filter((i) => (bag?.ingredients[i] ?? 0) > 0).map((i) => ({ key: `ing-${i}`, icon: art(i), name: INGREDIENT_NAMES[i], n: bag!.ingredients[i]!, value: (sellValue(`ing:${i}`) ?? 0) * bag!.ingredients[i]! })),
    ...Object.entries(bag?.specials ?? {}).filter(([, n]) => n > 0).map(([name, n]) => ({ key: `spec-${name}`, icon: art("basket"), name, detail: "Local specialty", n, value: (sellValue(`spec:${name}`) ?? 0) * n })),
    ...Object.entries(bag?.bait ?? {}).filter(([, n]) => n > 0).map(([food, n]) => ({ key: `bait-${food}`, icon: art("bait"), name: food, detail: "Cooked bait", n, value: (sellValue(`bait:${food}`) ?? 0) * n })),
    ...(bag?.recipes ?? []).map((id) => ({ key: `rec-${id}`, icon: art("jar"), name: secretById.get(id)?.food ?? id, detail: "Secret recipe (learned)" })),
  ];

  // Kit and spares.
  const kitRows: Row[] = (wallet?.kit ?? []).map((k) => {
    const brand = Object.keys(wallet?.brands?.[k] ?? {})[0] as BrandId | undefined;
    const life = wallet?.kitLife?.[k];
    return { key: `kit-${k}`, icon: art(k), name: `${brand ? brandById.get(brand)?.name : "Plain"} ${KIT[k].name.toLowerCase()}`, detail: life ? kitLifeText(life) : undefined };
  });
  const spareRows: Row[] = Object.entries(extras?.bagOther ?? {})
    .filter(([item]) => spareInfo(item))
    .map(([item, n]) => ({ key: item, icon: art(readSpare(item)?.kind), name: spareInfo(item)!.name, n }));

  // The station.
  const petRows: Row[] = (den?.pets ?? []).map((p) => ({ key: p.id, icon: <PetPortrait pet={{ species: p.species, breed: p.breed, coat: "natural", accessory: "none", variant: p.variant }} size={32} />, name: p.name, detail: `${PETS[p.species]?.name ?? p.species} · level ${petLevel(p.xp)}${p.listed ? " · up on Squatchslist" : p.active ? " · along on hunts" : ""}` }));
  const decorCount = new Map<string, number>();
  for (const id of [...(den?.owned ?? []), ...(den?.unit ?? [])]) decorCount.set(id, (decorCount.get(id) ?? 0) + 1);
  const unit = new Set(den?.unit ?? []);
  const decorRows: Row[] = [...decorCount.entries()].map(([id, n]) => ({ key: `dec-${id}`, icon: art(`decor-${id}`, Armchair), name: decorById.get(id)?.name ?? id, detail: unit.has(id) ? "At the storage unit" : undefined, n }));
  const styleRows: Row[] = Object.entries(den?.styles ?? wallet?.styles ?? {}).filter(([, n]) => n > 0).map(([item, n]) => ({ key: item, icon: art(styleByItem.get(item) ? `style-${styleByItem.get(item)!.id}` : null, Shirt), name: styleByItem.get(item)?.name ?? item, n, value: (wallet?.sellPrices?.[item] ?? 0) * n }));

  // Photos.
  const ph = extras?.photos;
  const photoRows: Row[] = ph
    ? [
        { key: "catches", icon: art("foot"), name: "Catches", detail: "In your field guide", n: extras!.catches },
        { key: "photos", icon: art("slab-label"), name: "Photos you hold", detail: `${ph.clear} clear · ${ph.graded} graded${ph.atBureau ? ` · ${ph.atBureau} at the Bureau` : ""}${ph.listed ? ` · ${ph.listed} listed` : ""}`, n: ph.total },
        ...(collection.length ? [{ key: "bought", icon: art("sold-stamp"), name: "Bought photos", detail: "Your collection", n: collection.length }] : []),
      ]
    : [];

  // At home, and on the way.
  const chestRows: Row[] = Object.entries(extras?.chest ?? {}).map(([item, n]) => ({ key: `chest-${item}`, icon: itemArt(item), name: item === "film" ? "Film" : itemName(item), n, value: (sellValue(item) ?? 0) * n || null }));
  const waitRows: Row[] = [
    ...(extras?.pickups ?? []).map((p, i) => ({ key: `pick-${i}`, icon: art("delivery-crate"), name: itemName(p.item), detail: `At the post office · ${p.what}`, n: p.qty })),
    ...(extras?.listings ?? []).map((l) => ({ key: `list-${l.id}`, icon: art("sq-mascot"), name: l.title, detail: `Up on Squatchslist · asking ${money(l.price)}` })),
  ];
  const keepRows: Row[] = Object.entries(extras?.bagOther ?? {})
    .filter(([item]) => !spareInfo(item))
    .map(([item, n]) => ({ key: item, icon: item === "feather" ? art("feather") : art(`decor-${item.replace(/^keepsake:/, "")}`, Gift), name: item === "feather" ? "Feathers" : item.replace(/^keepsake:/, "").replace(/-/g, " "), n }));

  const sections: { id: string; title: string; rows: Row[]; to: OwnedGo; label: string; empty?: string }[] = [
    { id: "money", title: "Money", rows: moneyRows, to: { tab: "money", view: "wallet" }, label: "Wallet" },
    { id: "gear", title: "Gear", rows: gearRows, to: { tab: "bag" }, label: "Bag", empty: "No gear. Pick some up at places around town." },
    { id: "kit", title: "Kit", rows: kitRows, to: { tab: "money", view: "shops", sub: "gear" }, label: "Shops", empty: "No kit yet." },
    { id: "food", title: "Food & recipes", rows: foodRows, to: { tab: "craft" }, label: "Craft", empty: "No ingredients or bait." },
    { id: "pets", title: "Pets", rows: petRows, to: { tab: "station", view: "pets" }, label: "Station", empty: "No pets yet." },
    { id: "decor", title: "Furniture & decor", rows: decorRows, to: { tab: "station", view: "shop" }, label: "Station", empty: "No furniture yet." },
    { id: "styles", title: "Pet coats & accessories", rows: styleRows, to: { tab: "station", view: "pets" }, label: "Station" },
    { id: "photos", title: "Catches & photos", rows: photoRows, to: { tab: "money", view: "friends" }, label: "Collection" },
    { id: "spares", title: "Spare & broken kit", rows: spareRows, to: { tab: "money", view: "shops", sub: "bench" }, label: "Repairs" },
    { id: "chest", title: "In your chest", rows: chestRows, to: { tab: "station", view: "home" }, label: "Station" },
    { id: "keep", title: "Keepsakes", rows: keepRows, to: { tab: "station", view: "home" }, label: "Station" },
    { id: "waiting", title: "Waiting & listed", rows: waitRows, to: { tab: "town", view: "list" }, label: "Squatchslist" },
  ];
  const worth = sections.flatMap((s) => s.rows).reduce((a, r) => a + (r.value ?? 0), 0);
  return createPortal(
    <div role="dialog" aria-label="Everything I own" className="journal hollow-paper fixed inset-0 z-[75] flex flex-col journal-screen bg-bg text-ink">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="font-serif text-2xl leading-none">Everything I own</p>
          <p className="mt-1 text-xs text-muted">Worth about {money(worth)} today (what has a price: cash, shares, funds, film and goods at the Exchange's bid).</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full border border-line">
          <X className="size-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {note ? <p className="mt-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
        {sections
          .filter((s) => s.rows.length || s.empty)
          .map((s) => (
            <section key={s.id} className="mt-4" aria-label={s.title}>
              <div className="flex items-center gap-2">
                <h3 className="flex-1 text-sm font-semibold tracking-wide text-muted uppercase">{s.title}</h3>
                <button type="button" onClick={() => go(s.to)} className="h-8 rounded-full border border-line px-3 text-xs">
                  {s.label} ›
                </button>
              </div>
              {s.rows.length ? (
                <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-surface">
                  {s.rows.map((r) => (
                    <li key={r.key} className="flex items-center gap-3 px-3 py-2">
                      {r.icon}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium">
                          {r.name}
                          {r.n != null && r.n !== 1 ? <span className="font-normal text-muted"> × {r.n.toLocaleString("en-US")}</span> : null}
                        </span>
                        {r.detail ? <span className="block truncate text-xs text-muted">{r.detail}</span> : null}
                      </span>
                      {r.value ? <span className="shrink-0 text-sm tabular-nums">{money(r.value)}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted">{s.empty}</p>
              )}
            </section>
          ))}
      </div>
    </div>,
    document.body,
  );
}
