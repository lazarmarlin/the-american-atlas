/**
 * Cryptid Hunt money: your Bounty Bucks and film (in the bag), and selling a
 * catch's photo (in the photo viewer). Prices and rules: src/lib/photo-market.ts.
 */
import { Exchange, WealthTax } from "@/components/hunt-exchange";
import { loadTax } from "@/lib/exchange-store";
import { STATION_LEVEL } from "@/lib/photo-market";
import { Critter } from "@/components/hunt-critter";
import { InsuranceCard } from "@/components/hunt-insurance";
import { ContractsBoard } from "@/components/hunt-contracts";
import type { HuntBag } from "@/lib/hunt";
import { useEffect, useState } from "react";
import type { PhotoOffers } from "@/lib/bounty";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { getHuntPhoto, keepSlab, markPhotoSold, saveHuntPhoto, useHuntPhoto } from "@/lib/hunt-photos";
import type { Listing, OwnedPhoto } from "@/lib/bounty";
import { creatureById } from "@/lib/cryptids";
import { createPortal } from "react-dom";
import { CryptidCamera } from "@/components/cryptid-camera";
import { SHOWN_CREATURES, TEST_APP } from "@/lib/cryptids";
import { Glyph } from "@/components/glyph";
import { NightRecordings } from "@/components/hunt-night";
import { FriendDen, PetPortrait } from "@/components/hunt-station";
import * as caseFilesSync from "@/lib/case-files";
import { LUXURY_LEVEL, variantById, BREED_PERK, BREEDS, PETS, petLabel, petShopPrice, SPECIES, STYLE_ITEMS, styleByItem, type Species } from "@/lib/station";
import { X } from "lucide-react";
import type { PhotoCard } from "@/lib/bounty";
import { analystLine, credName, credX, STATIONS, STATION_KINDS, CASH, COUNTER_FEE, COUNTER_MAX, cryptidIndex, filmText, indexHistory, KIT, KIT_KINDS, marketDay, money, movers, ROLL, SLAB_KINDS, SLAB_LOOKS, slabStyle, type Price } from "@/lib/photo-market";
import type { CaseSlab, EconomyReport, LedgerLine, Station } from "@/lib/bounty";
import type { Bounty } from "@/lib/photo-market";
import { lastKnownFix, readDeviceLocation } from "@/lib/nearby";
import { GEAR_GLYPHS, GEAR_KINDS, GEAR_NAMES } from "@/lib/hunt-supplies";
import { mishapLog } from "@/lib/hunt-mishaps";
import { badgeOf, brandById, SHOPS, statWords, type Brand, type BrandId, type ShopId } from "@/lib/brands";
import { BrandDesk } from "@/components/hunt-brand-desk";
import { HedgeFunds } from "@/components/hunt-funds";
import { spareInfo } from "@/lib/brand-events";
import { GLYPH_NAMES } from "@/lib/glyph-names";
import type { KitKind } from "@/lib/photo-market";
import type { GearKind } from "@/lib/hunt-supplies";

/** Fourteen days of film prices, as a little line. */
function FilmChart({ prices, label = "Film price" }: { prices: number[]; label?: string }) {
  const w = 140;
  const h = 36;
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const pts = prices.map((p, i) => `${((i / (prices.length - 1)) * w).toFixed(1)},${(h - 3 - ((p - lo) / Math.max(1, hi - lo)) * (h - 6)).toFixed(1)}`).join(" ");
  const last = pts.split(" ").at(-1)!.split(",");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label}, last ${prices.length} days: ${lo} to ${hi}`} className="shrink-0">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-muted" />
      <circle cx={last[0]} cy={last[1]} r="3" className="fill-accent" />
    </svg>
  );
}

/**
 * Basecamp's Money tab, in screens: your wallet, the markets, the shops, jobs (contracts, wanted
 * posters, hoaxes, recordings), the friends market, and Critter (the hunt's social feed). Markets
 * and Shops have screens of their own. The last screen you were on is remembered.
 */
export type MoneyView = "wallet" | "markets" | "shops" | "jobs" | "friends" | "critter";
const MONEY_VIEWS: { id: MoneyView; label: string; emoji: string; glyph?: string }[] = [
  { id: "wallet", label: "Wallet", emoji: "💵", glyph: "bounty-bucks" },
  { id: "markets", label: "Markets", emoji: "📈" },
  { id: "shops", label: "Shops", emoji: "🛒" },
  { id: "jobs", label: "Jobs", emoji: "📋" },
  { id: "friends", label: "Friends", emoji: "🤝" },
  { id: "critter", label: "Critter", emoji: "🦗", glyph: "critter-logo" },
];
const SUB: Partial<Record<MoneyView, { id: string; label: string }[]>> = {
  markets: [
    { id: "stocks", label: "Exchange" },
    { id: "funds", label: "Hedge funds" },
    { id: "index", label: "Cryptid Index" },
  ],
  shops: [
    { id: "gear", label: "Gear" },
    { id: "brands", label: "Brand desk" },
    { id: "pets", label: "Pets" },
    { id: "insurance", label: "Insurance" },
  ],
  jobs: [
    { id: "contracts", label: "Contracts" },
    { id: "wanted", label: "Wanted" },
    { id: "hoaxes", label: "Hoaxes" },
    { id: "night", label: "Recordings" },
  ],
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* fine */
  }
};
const recall = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
/** Open Money on a screen (from elsewhere in the app: "it's on the repair bench"). */
export function openMoney(view: MoneyView, sub?: string) {
  remember("hunt-money-view", view);
  if (sub) remember(`hunt-money-sub-${view}`, sub);
  window.dispatchEvent(new CustomEvent("hunt-money-view", { detail: { view, sub } }));
}

export function MoneyPanel({ bag = null, onBag }: { bag?: HuntBag | null; onBag?: (bag: HuntBag) => void } = {}) {
  const [view, setView] = useState<MoneyView>(() => {
    const v = recall("hunt-money-view");
    // (Before the screens it was "money" or "critter".)
    return MONEY_VIEWS.some((x) => x.id === v) ? (v as MoneyView) : "wallet";
  });
  const [sub, setSub] = useState<Record<string, string>>(() => Object.fromEntries(Object.keys(SUB).map((k) => [k, recall(`hunt-money-sub-${k}`) ?? SUB[k as MoneyView]![0]!.id])));
  useEffect(() => {
    void loadWallet();
    void loadTax();
    // Photos of yours that sold to a friend: marked sold on this phone, whichever screen is open.
    void import("@/lib/bounty")
      .then(async (b) => {
        for (const l of (await b.marketBoard()).sold) if (l.photo) await markPhotoSold(l.photo.specimenId, { to: l.soldTo ?? "a friend", amount: l.price, at: l.soldAt ?? Date.now() });
      })
      .catch(() => undefined);
    const go = (e: Event) => {
      const d = (e as CustomEvent<{ view: MoneyView; sub?: string }>).detail;
      setView(d.view);
      if (d.sub) setSub((s) => ({ ...s, [d.view]: d.sub! }));
    };
    window.addEventListener("hunt-money-view", go);
    return () => window.removeEventListener("hunt-money-view", go);
  }, []);
  const pick = (v: MoneyView) => {
    setView(v);
    remember("hunt-money-view", v);
  };
  const pickSub = (id: string) => {
    setSub((s) => ({ ...s, [view]: id }));
    remember(`hunt-money-sub-${view}`, id);
  };
  const subs = SUB[view];
  const at = sub[view];
  let body: React.ReactNode;
  if (view === "critter") body = <Critter bag={bag} onBag={onBag} />;
  else if (view === "wallet") body = <WalletPanel />;
  else if (view === "friends") body = <FriendsMarket />;
  else if (view === "markets") body = at === "funds" ? <HedgeFunds /> : at === "index" ? <CryptidIndex /> : <Exchange bag={bag} onBag={onBag} />;
  else if (view === "shops")
    body =
      at === "brands" ? (
        <BrandDesk />
      ) : at === "pets" ? (
        <>
          <PetShop />
          <PetSupplies />
        </>
      ) : at === "insurance" ? (
        <>
          <InsuranceCard />
          <BadLuck />
        </>
      ) : (
        <Outfitters />
      );
  else
    body =
      at === "wanted" ? (
        <WantedBoard />
      ) : at === "hoaxes" ? (
        <>
          <Credibility />
          <HoaxWorkshop />
        </>
      ) : at === "night" ? (
        <NightRecordings />
      ) : (
        <ContractsBoard />
      );
  return (
    <>
      <div className="mt-3 grid grid-cols-6 gap-1" role="tablist" aria-label="Money screens">
        {MONEY_VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            onClick={() => pick(v.id)}
            className={"flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold " + (view === v.id ? "bg-ink text-bg" : "border border-line text-muted")}
          >
            {v.glyph ? <Glyph name={v.glyph} emoji={v.emoji} size={18} /> : <span aria-hidden className="text-base leading-none">{v.emoji}</span>}
            {v.label}
          </button>
        ))}
      </div>
      {subs ? (
        <div className="mt-2 flex gap-1 overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label={`${MONEY_VIEWS.find((v) => v.id === view)!.label} screens`}>
          {subs.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={at === s.id} onClick={() => pickSub(s.id)} className={"h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold " + (at === s.id ? "bg-accent text-accent-ink" : "text-muted")}>
              {s.label}
            </button>
          ))}
        </div>
      ) : null}
      {view === "critter" ? body : <section className="mt-3 grid min-w-0 max-w-full grid-cols-1 gap-3">{body}</section>}
      <WealthTax />
    </>
  );
}

function WalletPanel() {
  const wallet = useWallet((s) => s.wallet);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(what: "buy" | "sell" | "coupon") {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const b = await import("@/lib/bounty");
      const next = what === "buy" ? await b.buyFilm({ data: { rolls: 1 } }) : what === "sell" ? await b.sellFilm({ data: { rolls: 1 } }) : await b.claimCoupon();
      useWallet.getState().set(next);
      setNote(what === "buy" ? `Bought a roll for ${money(wallet?.filmBuy ?? 0)}.` : what === "sell" ? `Sold a roll for ${money(wallet?.filmSell ?? 0)}.` : "The drugstore gave you a free roll. Go easy on it.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  }
  if (!wallet) return <p className="mt-6 text-center text-sm text-muted">Counting your money…</p>;
  const prices = wallet.filmChart;
  const yesterday = prices.at(-2) ?? wallet.filmBuy;
  const move = wallet.filmBuy - yesterday;
  const low = Math.min(...prices);
  return (
    <>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <div className="min-w-0 rounded-card border border-line bg-surface p-3">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">{CASH}</p>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 font-serif text-3xl">
            <Glyph name="bounty-bucks" size={28} />
            <span className="min-w-0 truncate">{wallet.cents ? `$${(wallet.cash + wallet.cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : money(wallet.cash)}</span>
          </p>
        </div>
        <div className="min-w-0 rounded-card border border-line bg-surface p-3">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Film</p>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 font-serif text-xl leading-tight">
            <Glyph name="film-roll" size={24} />
            <span className="min-w-0 truncate">{filmText(wallet.film)}</span>
          </p>
          <p className="text-xs text-muted">{wallet.film} shots · a roll is {ROLL}</p>
        </div>
      </div>
      <Credibility />
      <div className="rounded-card border border-line bg-surface p-3">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">Film market</p>
            <p className="mt-1 text-[15px]">
              A roll today: <b>{money(wallet.filmBuy)}</b>{" "}
              <span className={move > 0 ? "text-accent" : "text-muted"}>{move === 0 ? "· same as yesterday" : `${move > 0 ? "▲" : "▼"} ${money(Math.abs(move))}`}</span>
            </p>
            <p className="text-xs text-muted">
              Sells back for {money(wallet.filmSell)} · two-week low {money(low)}
            </p>
          </div>
          <FilmChart prices={prices} />
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={busy || wallet.cash < wallet.filmBuy} onClick={() => void run("buy")} className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm font-semibold disabled:border-line disabled:text-faint">
            Buy a roll · {money(wallet.filmBuy)}
          </button>
          <button type="button" disabled={busy || wallet.film < ROLL} onClick={() => void run("sell")} className="h-11 flex-1 rounded-lg border border-line text-sm disabled:text-faint">
            Sell a roll · {money(wallet.filmSell)}
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">Prices change every day. Buy cheap, sell when it's up: you only sell whole rolls.</p>
      </div>
      {wallet.coupon ? (
        <div className="rounded-card border border-accent bg-surface p-3">
          <p className="flex items-center gap-3 text-sm">
            <Glyph name="drugstore-coupon" size={44} />
            <span>Out of film and short on cash? The drugstore has a coupon for one free roll (every 3 days).</span>
          </p>
          <button type="button" disabled={busy} onClick={() => void run("coupon")} className="mt-2 h-11 w-full rounded-lg bg-accent text-sm font-semibold text-accent-ink">
            Use the coupon
          </button>
        </div>
      ) : null}
      {note ? <p className="rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
      <MoneyHistory />
      <DailyToggle />
      <ShareAlertsToggle />
      <EconomyAdmin />
      <p className="text-xs text-muted">Earn {CASH} by selling your catch photos: open one in Your catches and tap Sell. The creature stays in your guide.</p>
    </>
  );
}

function Why({ price }: { price: Price }) {
  return <span className="block text-[11px] text-white/55">{price.parts.join(" · ")}</span>;
}

/** Selling a catch's photo, from the photo viewer. */
export function SellPhoto({ specimenId, clear, state, paper, onSold }: { specimenId: string; clear: boolean; state: string; paper: string; onSold?: () => void }) {
  const [offers, setOffers] = useState<PhotoOffers | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/bounty")
      .then(({ photoOffers }) => photoOffers({ data: { id: specimenId, clear, state } }))
      .then(async (o) => {
        // Sold already (on another phone, or the receipt didn't get kept): keep the receipt now.
        if (o.sold) await markPhotoSold(specimenId, o.sold);
        if (live) setOffers(o);
      })
      .catch(() => live && setErr("No connection: buyers need one."));
    return () => {
      live = false;
    };
  }, [specimenId, clear, state]);
  async function sell(to: "bureau" | "paper" | "bounty", bounty = "") {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const { sellPhoto } = await import("@/lib/bounty");
      const r = await sellPhoto({ data: { id: specimenId, clear, state, to, paper, bounty } });
      await markPhotoSold(specimenId, { to: r.caught ? `${r.to} (caught it: a hoax)` : r.to, amount: r.amount, at: Date.now() });
      void loadWallet();
      setDone(r.caught ? `Caught! ${r.to} saw right through it and kept the photo. Your credibility took a hit.` : `Sold to ${r.to} for ${money(r.amount)}. You have ${money(r.cash)}.`);
      onSold?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That sale didn't go through.");
    } finally {
      setBusy(false);
    }
  }
  if (done) return <p className="mt-3 text-sm text-white/85">{done}</p>;
  if (err && !offers) return <p className="mt-3 text-xs text-white/70">{err}</p>;
  if (!offers) return <p className="mt-3 text-xs text-white/60">Asking the buyers…</p>;
  if (offers.notForSale) return <p className="mt-3 text-xs text-white/70">{offers.notForSale}</p>;
  return (
    <div className="mx-auto mt-3 grid max-w-sm gap-2 text-left">
      <p className="text-center text-xs text-white/60">You sell the photo. The creature stays in your guide.</p>
      {offers.bounties.map((b) => (
        <button key={b.id} type="button" disabled={busy} onClick={() => void sell("bounty", b.id)} className="rounded-xl border-2 border-dashed border-[#e7c96a] bg-[#e7c96a]/10 px-4 py-2.5 disabled:opacity-60">
          <span className="flex items-center justify-between gap-2 text-sm font-semibold">
            <span className="truncate">WANTED · {b.title}</span>
            <span>{money(b.reward)}</span>
          </span>
          <span className="block text-[11px] text-white/55">{b.from === "paper" ? `${paper || "Your local paper"}'s poster` : "The Bureau's poster"} · pays once</span>
        </button>
      ))}
      {offers.paper ? (
        <button type="button" disabled={busy} onClick={() => void sell("paper")} className="rounded-xl bg-white px-4 py-2.5 text-black disabled:opacity-60">
          <span className="flex items-center justify-between gap-2 text-sm font-semibold">
            <span className="truncate">{paper || "Your local paper"} · front page</span>
            <span>{money(offers.paper.amount)}</span>
          </span>
          <span className="block text-[11px] text-black/55">One photo a day, clear ones only</span>
        </button>
      ) : offers.paperNote ? (
        <p className="text-center text-[11px] text-white/55">{offers.paperNote}</p>
      ) : null}
      {offers.bureau ? (
        <button type="button" disabled={busy} onClick={() => void sell("bureau")} className="rounded-xl border border-white/40 px-4 py-2.5 disabled:opacity-60">
          <span className="flex items-center justify-between gap-2 text-sm font-semibold">
            <span>The Bureau</span>
            <span>{money(offers.bureau.amount)}</span>
          </span>
          <Why price={offers.bureau} />
        </button>
      ) : null}
      {err ? <p className="text-center text-xs text-white/70">{err}</p> : null}
    </div>
  );
}

/** The outfitters: kit (one of each, it can break) and bag gear (saves the walk). Today's prices. */
function Outfitters() {
  const wallet = useWallet((s) => s.wallet);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [shop, setShop] = useState<ShopId>("ridgeway");
  if (!wallet) return null;
  async function buyBrand(item: string, brand: BrandId, name: string) {
    if (busy) return;
    setBusy(`${item}|${brand}`);
    setNote(null);
    try {
      const { buyBranded } = await import("@/lib/bounty");
      useWallet.getState().set(await buyBranded({ data: { item, brand, shop } }));
      setNote(`Bought: ${name}.`);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn't go through.");
    } finally {
      setBusy(null);
    }
  }
  async function buy(item: string, name: string) {
    if (busy) return;
    setBusy(item);
    setNote(null);
    try {
      const { buyItem } = await import("@/lib/bounty");
      useWallet.getState().set(await buyItem({ data: { item } }));
      setNote(`Bought: ${name}.`);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn't go through.");
    } finally {
      setBusy(null);
    }
  }
  // Art drops in as public/hunt-glyphs/<name>.webp (scripts/make-glyphs.py); the emoji until then.
  const row = (item: string, emoji: string, name: string, what: string, have: string | null, can: boolean) => (
    <li key={item} className="flex items-center gap-3 px-3 py-2.5">
      <Glyph name={item.startsWith("look:") ? "slab-label" : item.startsWith("station:") ? `station-${item.split(":")[1]}` : item.split(":")[1]} emoji={emoji} size={32} />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{name}</span>
        <span className="block text-xs text-muted">{what}</span>
        {have ? <span className="block text-xs text-faint">{have}</span> : null}
      </span>
      <button type="button" disabled={!can || busy !== null || wallet.cash < (wallet.prices[item] ?? Infinity)} onClick={() => void buy(item, name)} className="h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint">
        {have === "You have one" ? "Owned" : money(wallet.prices[item] ?? 0)}
      </button>
    </li>
  );
  const here = SHOPS.find((x) => x.id === shop)!;
  const low = (n: string) => (/^[A-Z]{2}/.test(n) ? n : n[0]!.toLowerCase() + n.slice(1));
  // One brand's shelf: what it makes, its price today, what you already have of it.
  const shelf = (b: Brand) => {
    const kinds = b.makes.filter((k) => (KIT_KINDS as string[]).includes(k) || (GEAR_KINDS as string[]).includes(k));
    return (
      <div key={b.id} data-brand={b.id} className="border-t border-line">
        <div className="flex items-center gap-3 px-3 pt-3">
          <Glyph name={badgeOf(b, (n) => GLYPH_NAMES.has(n))} emoji={b.emoji} size={36} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{b.name} {b.sym ? <span className="font-mono text-xs text-faint">{b.sym}</span> : null}</span>
            <span className="block text-xs text-muted italic">{b.tagline}</span>
            <span className="block text-xs text-faint">{statWords(b)}</span>
          </span>
        </div>
        <ul className="mt-1 divide-y divide-line">
          {kinds.map((k) => {
            const isKit = (KIT_KINDS as string[]).includes(k);
            const item = isKit ? `kit:${k}` : `gear:${k}`;
            const price = wallet.brandPrices?.[`${item}|${b.id}`];
            if (!price) return null;
            const mine = wallet.brands?.[k]?.[b.id] ?? 0;
            const name = isKit ? KIT[k as KitKind].name : GEAR_NAMES[k as GearKind];
            const emoji = isKit ? KIT[k as KitKind].emoji : GEAR_GLYPHS[k as GearKind];
            const ownsKit = isKit && wallet.kit.includes(k as KitKind);
            const have = isKit ? (mine ? "You have this one" : ownsKit ? "Swaps out the one you have" : null) : `In your bag: ${mine} ${b.name}, ${wallet.gear[k as GearKind] ?? 0} of ${wallet.gearCap} in all`;
            const full = !isKit && (wallet.gear[k as GearKind] ?? 0) >= wallet.gearCap;
            return (
              <li key={item} className="flex items-center gap-3 px-3 py-2.5">
                <Glyph name={k} emoji={emoji} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{b.name} {low(name)}</span>
                  {have ? <span className="block text-xs text-faint">{have}</span> : null}
                </span>
                <button type="button" disabled={(isKit && mine > 0) || full || busy !== null || wallet.cash < price} onClick={() => void buyBrand(item, b.id, `${b.name} ${low(name)}`)} className="h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint">
                  {isKit && mine ? "Owned" : money(price)}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };
  return (
    <div className="rounded-card border border-line bg-surface">
      <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Shops</p>
      <div role="tablist" className="flex gap-1.5 overflow-x-auto px-3 pt-2">
        {SHOPS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={shop === x.id} onClick={() => setShop(x.id)} className={"shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold " + (shop === x.id ? "bg-accent text-white" : "border border-line text-muted")}>
            {x.name}
          </button>
        ))}
      </div>
      <p className="px-3 pt-2 text-xs text-muted italic">{here.tagline}</p>
      <p className="px-3 text-xs text-muted">Prices change daily and move with each brand's stock. Kit breaks now and then, more in bad weather; tougher brands survive more.</p>
      {shop === "ridgeway" ? (
      <ul className="mt-1 divide-y divide-line">
        {KIT_KINDS.map((k) => {
          const owned = wallet.kit.includes(k);
          return row(`kit:${k}`, KIT[k].emoji, KIT[k].name, KIT[k].what, owned ? "You have one" : null, !owned);
        })}
        {STATION_KINDS.filter((st) => STATIONS[st].price).map((st) => {
          const owned = wallet.stations.includes(st);
          return row(`station:${st}`, STATIONS[st].emoji, `${STATIONS[st].name} field station`, `A bigger room for your furniture and pets. Hunter level ${STATION_LEVEL[st]}+.`, owned ? "You have one" : null, !owned);
        })}
        {SLAB_KINDS.filter((l) => SLAB_LOOKS[l].price).map((l) => {
          const owned = wallet.looks.includes(l);
          return row(`look:${l}`, "🏷️", `${SLAB_LOOKS[l].name} slab label`, "A look for your graded slabs. Friends see it in your display case.", owned ? "You have one" : null, !owned);
        })}
        {GEAR_KINDS.map((g) => {
          const have = wallet.gear[g] ?? 0;
          return row(`gear:${g}`, GEAR_GLYPHS[g], GEAR_NAMES[g], "Plain bag gear (also free at places around town).", `In your bag: ${have} of ${wallet.gearCap}`, have < wallet.gearCap);
        })}
      </ul>
      ) : null}
      {here.brands.filter((id): id is BrandId => id !== "plain").map((id) => shelf(brandById.get(id)!))}
      {wallet.looks.length > 1 ? (
        <div className="border-t border-line px-3 py-3">
          <p className="text-sm">Your slab label</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {wallet.looks.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={wallet.slabLook === l}
                onClick={() => void import("@/lib/bounty").then(({ setSlabLook }) => setSlabLook({ data: { look: l } })).then((w) => useWallet.getState().set(w)).catch(() => {})}
                className={"rounded-md px-3 py-1.5 font-mono text-xs font-bold " + (wallet.slabLook === l ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "")}
                style={slabStyle(l)}
              >
                {SLAB_LOOKS[l].name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {note ? <p className="mx-3 mb-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
    </div>
  );
}

/** What broke and got lost lately. */
function BadLuck() {
  const [log] = useState(() => mishapLog());
  if (!log.length) return null;
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Bad luck</p>
      <ul className="mt-1 grid gap-1 text-sm">
        {log.slice(0, 8).map((m) => (
          <li key={m.at + m.text}>
            <span className="text-faint">{new Date(m.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · </span>
            {m.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Grading, from the photo viewer: send it in, wait, see the slab, crack it and try again. */
export function GradePhoto({ specimenId, clear }: { specimenId: string; clear: boolean }) {
  const [card, setCard] = useState<PhotoCard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  async function show(next: PhotoCard) {
    setCard(next);
    await keepSlab(specimenId, next.grade != null && next.label ? { grade: next.grade, label: next.label } : null);
  }
  useEffect(() => {
    let live = true;
    void import("@/lib/bounty")
      .then(({ photoCard }) => photoCard({ data: { id: specimenId, clear } }))
      .then((c) => live && void show(c))
      .catch(() => live && setErr("No connection: the Bureau needs one."));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specimenId, clear]);
  async function send(express: boolean) {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const { sendForGrading } = await import("@/lib/bounty");
      await show(await sendForGrading({ data: { id: specimenId, clear, express } }));
      void loadWallet();
      setNote(express ? "Sent express. Back in an hour." : "Sent. The Bureau takes about a day.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The Bureau didn't take it.");
    } finally {
      setBusy(false);
    }
  }
  async function crack() {
    if (busy) return;
    if (!sure) return setSure(true);
    setBusy(true);
    setErr(null);
    setSure(false);
    try {
      const { crackSlab } = await import("@/lib/bounty");
      const r = await crackSlab({ data: { id: specimenId, clear } });
      await show(r);
      setNote(r.scuffed ? "Cracked it open… and scuffed the photo getting it out. Oops." : "Cracked it open. It's a raw photo again.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }
  if (err && !card) return <p className="mt-3 text-xs text-white/70">{err}</p>;
  if (!card) return <p className="mt-3 text-xs text-white/60">Calling the Bureau…</p>;
  if (card.no) return <p className="mt-3 text-xs text-white/70">{card.no}</p>;
  const hours = card.readyAt ? Math.max(1, Math.round((card.readyAt - Date.now()) / 3_600_000)) : 0;
  return (
    <div className="mx-auto mt-3 grid max-w-sm gap-2 text-left">
      {card.readyAt ? (
        <div className="grid justify-items-center gap-1 text-center">
          <Glyph name="bureau-envelope" size={72} />
          <p className="text-sm text-white/85">At the Cryptozoological Authentication Bureau. Back in about {hours} {hours === 1 ? "hour" : "hours"}.</p>
        </div>
      ) : card.grade != null ? (
        <>
          <p className="text-center text-sm text-white/85">
            Graded <b>{card.label}</b>
            {card.enhanced ? " · enhanced" : ""}. It sells by its grade now.
          </p>
          <CaseToggle specimenId={specimenId} clear={clear} shown={card.shown} onChange={(shown) => setCard((c) => (c ? { ...c, shown } : c))} />
          <button type="button" disabled={busy} onClick={() => void crack()} className="rounded-xl border border-white/40 px-4 py-2.5 text-sm disabled:opacity-60">
            {sure ? "Tap again: crack the slab (the grade's gone)" : "Crack the slab and send it again"}
          </button>
        </>
      ) : (
        <>
          <div className="flex justify-center">
            <Glyph name="bureau-seal" size={56} />
          </div>
          <p className="text-center text-xs text-white/60">The Bureau grades it 1 to 10. Graded photos sell by grade: a 9 is worth far more than raw, a 4 less.{card.cracks ? ` Sent ${card.cracks + 1 > 2 ? "again" : "back"} after ${card.cracks} ${card.cracks === 1 ? "crack" : "cracks"}.` : ""}</p>
          <button type="button" disabled={busy} onClick={() => void send(false)} className="flex items-center justify-between rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            <span>Standard · about a day</span>
            <span>{money(card.fee)}</span>
          </button>
          <button type="button" disabled={busy} onClick={() => void send(true)} className="flex items-center justify-between rounded-xl border border-white/40 px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
            <span>Express · an hour</span>
            <span>{money(card.expressFee)}</span>
          </button>
          <PhotoCounter specimenId={specimenId} clear={clear} enhanced={card.enhanced} onDone={(c) => void show(c)} />
        </>
      )}
      {note ? <p className="text-center text-xs text-white/75">{note}</p> : null}
      {err ? <p className="text-center text-xs text-white/70">{err}</p> : null}
    </div>
  );
}

/** A photo counter (drugstore, big-box store, camera shop): touch the photo up before it's graded. */
function PhotoCounter({ specimenId, clear, enhanced, onDone }: { specimenId: string; clear: boolean; enhanced: number; onDone: (card: PhotoCard) => void }) {
  const [counter, setCounter] = useState<{ name: string; usedToday: boolean } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [fix, setFix] = useState<{ lat: number; lon: number } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const here = lastKnownFix() ?? (await readDeviceLocation().catch(() => null));
      if (!here || !live) return live && setCounter(null);
      setFix(here);
      const { nearCounter } = await import("@/lib/bounty");
      const c = await nearCounter({ data: { lat: here.lat, lon: here.lon } }).catch(() => null);
      if (live) setCounter(c);
    })();
    return () => {
      live = false;
    };
  }, []);
  async function go() {
    if (!fix || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const { touchUp, photoCard } = await import("@/lib/bounty");
      const r = await touchUp({ data: { id: specimenId, clear, lat: fix.lat, lon: fix.lon } });
      void loadWallet();
      setCounter((c) => (c ? { ...c, usedToday: true } : c));
      setNote(r.maxed ? `${r.counter} did what they could. That's as good as it gets.` : `The tech at ${r.counter} ran it through the machine. It looks… a little better?`);
      onDone(await photoCard({ data: { id: specimenId, clear } }));
    } catch (e) {
      setNote(e instanceof Error ? e.message : "The machine's down.");
    } finally {
      setBusy(false);
    }
  }
  const done = enhanced > 0 ? <p className="text-center text-[11px] text-white/55">Touched up at a photo counter{enhanced >= COUNTER_MAX ? " (all it can take)" : ""}. Graded, it'll say Enhanced.</p> : null;
  if (counter === undefined) return done;
  if (!counter)
    return (
      <>
        {done}
        <p className="text-center text-[11px] text-white/55">Photo counters at drugstores, big-box stores and camera shops (Walmart, CVS, Walgreens, Target…) can touch a photo up before it's graded.</p>
      </>
    );
  return (
    <>
      {done}
      <button type="button" disabled={busy || counter.usedToday || enhanced >= COUNTER_MAX} onClick={() => void go()} className="flex items-center justify-between rounded-xl border border-white/40 px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
        <span className="truncate">{counter.usedToday ? `${counter.name}: done for today` : `Touch it up at ${counter.name}`}</span>
        <span>{money(COUNTER_FEE)}</span>
      </button>
      {note ? <p className="text-center text-xs text-white/75">{note}</p> : null}
    </>
  );
}

// --- The friends market

/** A small JPEG of a photo, for a listing. */
async function thumbOf(url: string): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const w = 240;
  const h = Math.round((w * img.naturalHeight) / Math.max(1, img.naturalWidth));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(img, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.7);
}

const nameOfKind = (kind: string) => creatureById.get(kind)?.name ?? "Cryptid";

/** Listing a photo for your friends (from a photo viewer). */
export function ListPhoto({ specimenId, clear }: { specimenId: string; clear: boolean }) {
  const photo = useHuntPhoto(specimenId);
  const [card, setCard] = useState<PhotoCard | null>(null);
  const [mine, setMine] = useState<Listing | null>(null);
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const b = await import("@/lib/bounty");
      const [c, board, offers] = await Promise.all([
        b.photoCard({ data: { id: specimenId, clear } }),
        b.marketBoard(),
        b.photoOffers({ data: { id: specimenId, clear, state: useWallet.getState().where.state } }).catch(() => null),
      ]);
      if (!live) return;
      setCard(c);
      setMine(board.mine.find((l) => l.photo?.specimenId === specimenId) ?? null);
      // A start: a bit over what the Bureau pays.
      if (offers?.bureau) setPrice(String(Math.max(1, Math.round(offers.bureau.amount * 1.25))));
    })().catch(() => live && setNote("No connection: the market needs one."));
    return () => {
      live = false;
    };
  }, [specimenId, clear]);
  async function list() {
    if (busy || !photo?.url) return;
    setBusy(true);
    setNote(null);
    try {
      const { listPhoto } = await import("@/lib/bounty");
      await listPhoto({ data: { id: specimenId, clear, price: Number(price), image: photo.url, thumb: await thumbOf(photo.url) } });
      setNote(`Listed for ${money(Number(price))}. Your friends can buy it under Money › Friends. The Bureau takes 5%.`);
      setCard((c) => (c ? { ...c, listed: true } : c));
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't list.");
    } finally {
      setBusy(false);
    }
  }
  async function takeDown() {
    if (busy || !mine) return;
    setBusy(true);
    try {
      const { cancelListing } = await import("@/lib/bounty");
      useWallet.getState().set(await cancelListing({ data: { id: mine.id } }));
      setMine(null);
      setCard((c) => (c ? { ...c, listed: false } : c));
      setNote("Taken down.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }
  if (!card) return <p className="mt-3 text-xs text-white/60">{note ?? "Opening the market…"}</p>;
  if (card.no) return <p className="mt-3 text-xs text-white/70">Photos of sacred figures aren't for sale.</p>;
  if (card.readyAt) return <p className="mt-3 text-xs text-white/70">It's at the Bureau being graded.</p>;
  return (
    <div className="mx-auto mt-3 grid max-w-sm gap-2 text-left">
      {card.listed ? (
        <>
          <p className="text-center text-sm text-white/85">Listed for your friends{mine ? ` at ${money(mine.price)}` : ""}.</p>
          <button type="button" disabled={busy || !mine} onClick={() => void takeDown()} className="rounded-xl border border-white/40 px-4 py-2.5 text-sm disabled:opacity-60">
            Take it down
          </button>
        </>
      ) : (
        <>
          <p className="text-center text-xs text-white/60">Sell it to a friend at your price. They see it under Money › Friends. The Bureau takes 5%.</p>
          <div className="flex gap-2">
            <label className="flex h-11 flex-1 items-center gap-1 rounded-xl border border-white/40 px-3">
              <span className="text-white/60">$</span>
              <input inputMode="numeric" aria-label="Price" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 7))} className="w-full bg-transparent text-sm outline-none" />
            </label>
            <button type="button" disabled={busy || !Number(price)} onClick={() => void list()} className="h-11 rounded-xl bg-white px-4 text-sm font-semibold text-black disabled:opacity-60">
              List it
            </button>
          </div>
        </>
      )}
      {note ? <p className="text-center text-xs text-white/75">{note}</p> : null}
    </div>
  );
}

/** Friends' listings, your listings, your collection, and film for sale. In the Money tab. */
function FriendsMarket() {
  const wallet = useWallet((s) => s.wallet);
  const [board, setBoard] = useState<{ friends: Listing[]; mine: Listing[]; sold: Listing[] } | null>(null);
  const [owned, setOwned] = useState<OwnedPhoto[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rolls, setRolls] = useState("1");
  const [filmAsk, setFilmAsk] = useState("");
  const [open, setOpen] = useState<OwnedPhoto | null>(null);
  async function refresh() {
    const b = await import("@/lib/bounty");
    const [next, mine] = await Promise.all([b.marketBoard(), b.myCollection()]);
    setBoard(next);
    setOwned(mine);
    // Yours that sold to a friend: the picture's theirs now.
    for (const l of next.sold) if (l.photo) await markPhotoSold(l.photo.specimenId, { to: l.soldTo ?? "a friend", amount: l.price, at: l.soldAt ?? Date.now() });
  }
  useEffect(() => {
    void refresh().catch(() => setNote("No connection: the market needs one."));
  }, []);
  async function buy(l: Listing) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const { buyListing } = await import("@/lib/bounty");
      const r = await buyListing({ data: { id: l.id } });
      useWallet.getState().set(r.wallet);
      if (r.photo) await saveHuntPhoto(r.photo.specimenId, { url: r.photo.image, clear: r.photo.clear, odds: 0, at: Date.now(), bought: { from: r.photo.from, price: r.photo.price, at: Date.now(), kind: r.photo.kind } });
      if (l.what === "pet") void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
      setNote(l.what === "pet" && l.pet ? `${l.pet.name} is yours now. Say hello in the Station tab.` : l.what === "item" ? `Bought ${spareInfo(l.item ?? "")?.name ?? styleByItem.get(l.item ?? "")?.name ?? "it"} from ${l.seller}.` : l.photo ? `Bought ${l.seller}'s ${nameOfKind(l.photo.kind)} photo. It's in your collection.` : `Bought ${l.rolls} ${l.rolls === 1 ? "roll" : "rolls"} of film from ${l.seller}.`);
      await refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  }
  async function cancel(l: Listing) {
    if (busy) return;
    setBusy(true);
    try {
      const { cancelListing } = await import("@/lib/bounty");
      useWallet.getState().set(await cancelListing({ data: { id: l.id } }));
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  async function sellFilm() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const { listFilm } = await import("@/lib/bounty");
      useWallet.getState().set(await listFilm({ data: { rolls: Number(rolls), price: Number(filmAsk) } }));
      setNote("Film listed for your friends.");
      await refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't list.");
    } finally {
      setBusy(false);
    }
  }
  const what = (l: Listing) =>
    l.what === "pet" && l.pet ? (
      <>
        <span className="block truncate text-[15px] font-medium">
          {l.pet.name} · level {l.pet.level}
        </span>
        <span className="block text-xs text-muted">
          {petLabel(l.pet.species as Species, l.pet.breed)}
          {l.pet.variant && variantById.get(l.pet.variant) ? <b className="ml-1 text-[#c9a54a]">✨ {variantById.get(l.pet.variant)!.name} (rare)</b> : null}
        </span>
      </>
    ) : l.what === "item" ? (
      <>
        <span className="block truncate text-[15px] font-medium">{spareInfo(l.item ?? "")?.name ?? styleByItem.get(l.item ?? "")?.name ?? "Pet supplies"}</span>
        <span className="block text-xs text-muted">{spareInfo(l.item ?? "") ? "Used kit: it goes in your spares (Money › Shops › Brand desk)" : `Market price today ${money(wallet?.prices[l.item ?? ""] ?? 0)}`}</span>
      </>
    ) : l.photo ? (
      <>
        <span className="block truncate text-[15px] font-medium">{nameOfKind(l.photo.kind)}</span>
        <span className="block truncate text-xs text-muted">
          {[l.photo.label ?? (l.photo.clear ? "Clear" : "Blurry"), l.photo.enhanced && l.photo.label ? "Enhanced" : "", l.photo.notable ?? l.photo.size].filter(Boolean).join(" · ")}
        </span>
      </>
    ) : (
      <>
        <span className="block text-[15px] font-medium">
          {l.rolls} {l.rolls === 1 ? "roll" : "rolls"} of film
        </span>
        <span className="block text-xs text-muted">{money(l.price / Math.max(1, l.rolls ?? 1))} a roll · store price today {money(wallet?.filmBuy ?? 0)}</span>
      </>
    );
  const pic = (l: Listing) =>
    l.photo?.thumb ? (
      <img src={l.photo.thumb} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
    ) : (
      <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-elevated text-2xl">
        {l.what === "pet" && l.pet ? <PetPortrait pet={{ species: l.pet.species as Species, breed: l.pet.breed, coat: "natural", accessory: "none", variant: l.pet.variant }} size={44} /> : l.what === "item" ? (spareInfo(l.item ?? "")?.emoji ?? styleByItem.get(l.item ?? "")?.emoji ?? "🎁") : "🎞️"}
      </span>
    );
  return (
    <div className="rounded-card border border-line bg-surface">
      <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Friends market</p>
      {!board ? (
        <p className="px-3 py-3 text-sm text-muted">{note ?? "Opening the market…"}</p>
      ) : (
        <>
          {board.friends.length ? (
            <ul className="mt-1 divide-y divide-line">
              {board.friends.map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-3 py-2.5">
                  {pic(l)}
                  <span className="min-w-0 flex-1">
                    {what(l)}
                    <span className="block text-xs text-faint">from {l.seller}</span>
                  </span>
                  <button type="button" disabled={busy || (wallet?.cash ?? 0) < l.price} onClick={() => void buy(l)} className="h-10 shrink-0 rounded-lg border border-ink px-3 text-sm font-semibold disabled:border-line disabled:text-faint">
                    {money(l.price)}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm text-muted">Nothing for sale from your friends right now. List a photo from its viewer (List), or film below.</p>
          )}
          {board.mine.length ? (
            <>
              <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Your listings</p>
              <ul className="divide-y divide-line">
                {board.mine.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 px-3 py-2.5">
                    {pic(l)}
                    <span className="min-w-0 flex-1">
                      {what(l)}
                      <span className="block text-xs text-faint">asking {money(l.price)}</span>
                    </span>
                    <button type="button" disabled={busy} onClick={() => void cancel(l)} className="h-10 shrink-0 rounded-lg border border-line px-3 text-sm">
                      Take down
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {board.sold.length ? (
            <p className="px-3 pt-2 text-xs text-muted">
              Sold lately: {board.sold.slice(0, 5).map((l) => `${l.what === "pet" ? (l.pet?.name ?? "a pet") : l.what === "item" ? (spareInfo(l.item ?? "")?.name ?? styleByItem.get(l.item ?? "")?.name ?? "an item") : l.photo ? nameOfKind(l.photo.kind) : `${l.rolls} film`} to ${l.soldTo} (${money(l.price)})`).join(" · ")}
            </p>
          ) : null}
          {owned.length ? (
            <>
              <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Your collection · bought photos</p>
              <ul className="grid grid-cols-4 gap-2 px-3 py-2">
                {owned.map((o) => (
                  <li key={o.specimenId}>
                    <CollectionThumb owned={o} onOpen={() => setOpen(o)} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <div className="border-t border-line px-3 py-3">
            <p className="text-sm">Sell film to your friends</p>
            <div className="mt-2 flex gap-2">
              <label className="flex h-11 w-24 items-center gap-1 rounded-lg border border-line px-2 text-sm">
                <input inputMode="numeric" aria-label="Rolls" value={rolls} onChange={(e) => setRolls(e.target.value.replace(/\D/g, "").slice(0, 2))} className="w-8 bg-transparent outline-none" />
                rolls
              </label>
              <label className="flex h-11 flex-1 items-center gap-1 rounded-lg border border-line px-2 text-sm">
                $<input inputMode="numeric" aria-label="Price for the film" placeholder="price" value={filmAsk} onChange={(e) => setFilmAsk(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full bg-transparent outline-none" />
              </label>
              <button type="button" disabled={busy || !Number(rolls) || !Number(filmAsk) || (wallet?.film ?? 0) < Number(rolls) * ROLL} onClick={() => void sellFilm()} className="h-11 rounded-lg border border-ink px-3 text-sm font-semibold disabled:border-line disabled:text-faint">
                List
              </button>
            </div>
          </div>
        </>
      )}
      {note && board ? <p className="mx-3 mb-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
      {open ? <CollectionViewer owned={open} onClose={() => (setOpen(null), void refresh())} /> : null}
    </div>
  );
}

/** A bought photo's picture (fetched to this phone if it isn't here yet). */
function useCollectionPicture(o: OwnedPhoto) {
  const photo = useHuntPhoto(o.specimenId);
  useEffect(() => {
    let live = true;
    void getHuntPhoto(o.specimenId).then(async (have) => {
      if (have?.url || !live) return;
      const { collectionImage } = await import("@/lib/bounty");
      const r = await collectionImage({ data: { id: o.specimenId } }).catch(() => null);
      if (r && live) await saveHuntPhoto(o.specimenId, { url: r.image, clear: o.clear, odds: 0, at: Date.now(), bought: { from: "a friend", price: 0, at: Date.now(), kind: o.kind } });
    });
    return () => {
      live = false;
    };
  }, [o.specimenId, o.clear, o.kind]);
  return photo;
}

function CollectionThumb({ owned, onOpen }: { owned: OwnedPhoto; onOpen: () => void }) {
  const photo = useCollectionPicture(owned);
  return (
    <button type="button" aria-label={`${nameOfKind(owned.kind)} photo`} onClick={onOpen} className="relative block w-full">
      {photo?.url ? <img src={photo.url} alt="" className="aspect-square w-full rounded-lg object-cover" /> : <span className="grid aspect-square w-full place-items-center rounded-lg bg-elevated text-xl">📷</span>}
      {owned.grade != null ? <span className="absolute -right-1 -bottom-1 rounded-full bg-[#b3261e] px-1 text-[9px] font-bold text-white">{owned.grade}</span> : null}
      {owned.listed ? <span className="absolute top-1 left-1 rounded bg-black/70 px-1 text-[9px] font-bold text-white">LISTED</span> : null}
      {owned.exposed ? <span className="absolute top-1 left-1 rounded bg-[#b3261e] px-1 text-[9px] font-bold text-white">HOAX</span> : owned.staged ? <span className="absolute top-1 left-1 rounded bg-black/70 px-1 text-[9px] font-bold text-white">STAGED</span> : null}
    </button>
  );
}

/** A bought photo, big: grade it, sell it, or list it again. */
function CollectionViewer({ owned, onClose }: { owned: OwnedPhoto; onClose: () => void }) {
  const photo = useCollectionPicture(owned);
  const where = useWallet((s) => s.where);
  const [panel, setPanel] = useState<"grade" | "sell" | "list" | null>(null);
  const name = nameOfKind(owned.kind);
  return createPortal(
    <div role="dialog" aria-label={`${name} photo (bought)`} className="fixed inset-0 z-[80] flex flex-col overflow-x-hidden overflow-y-auto bg-black text-white">
      <div className="safe-top flex items-center gap-3 px-4 py-3">
        <p className="min-w-0 flex-1 truncate text-sm text-white/70">{photo?.bought ? `Bought from ${photo.bought.from}${photo.bought.price ? ` for ${money(photo.bought.price)}` : ""}` : "Your collection"}</p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-white/10">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-3">
        {photo?.sold ? (
          <p className="text-sm text-white/80">Sold to {photo.sold.to} for {money(photo.sold.amount)}.</p>
        ) : photo?.url ? (
          <img src={photo.url} alt={`${name} photo`} className="max-h-[50vh] max-w-full rounded-lg object-contain" />
        ) : (
          <p className="text-sm text-white/60">Getting the picture…</p>
        )}
      </div>
      <div className="px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+20px)] text-center">
        <p className="font-serif text-2xl">{name}</p>
        <p className="mt-1 text-sm text-white/80">{[owned.label ?? (owned.clear ? "Clear" : "Blurry"), owned.notable ?? owned.size].filter(Boolean).join(" · ")}</p>
        {!photo?.sold ? (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {(["grade", "sell", "list"] as const).map((p) => (
              <button key={p} type="button" aria-expanded={panel === p} onClick={() => setPanel((v) => (v === p ? null : p))} className="rounded-full border border-white/60 px-4 py-2.5 text-sm font-semibold">
                {p === "grade" ? "Grade" : p === "sell" ? "Sell" : "List"}
              </button>
            ))}
          </div>
        ) : null}
        {panel === "grade" && !photo?.sold ? <GradePhoto specimenId={owned.specimenId} clear={owned.clear} /> : null}
        {panel === "sell" && !photo?.sold ? <SellPhoto specimenId={owned.specimenId} clear={owned.clear} state={where.state} paper={where.paper} /> : null}
        {panel === "list" && !photo?.sold ? <ListPhoto specimenId={owned.specimenId} clear={owned.clear} /> : null}
      </div>
    </div>,
    document.body,
  );
}

/** The Cryptid Index: today's number, a month of it, the movers, and the analyst. */
function CryptidIndex() {
  const day = marketDay();
  const hist = indexHistory(day);
  const now = cryptidIndex(day);
  const prev = hist.at(-2) ?? now;
  const pct = ((now - prev) / prev) * 100;
  const m = movers(day);
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Cryptid Index · CRYX</p>
          <p className="mt-1 font-serif text-2xl">
            {now.toFixed(1)}{" "}
            <span className={"font-sans text-sm " + (pct >= 0 ? "text-accent" : "text-muted")}>
              {pct >= 0 ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}%
            </span>
          </p>
        </div>
        <FilmChart prices={hist} label="Cryptid Index" />
      </div>
      <p className="mt-2 break-words text-xs">
        <span className="text-accent">▲</span> {m.up.map((x) => `${x.name} ${x.pct}%`).join(" · ")}
      </p>
      <p className="break-words text-xs">
        <span className="text-muted">▼</span> {m.down.map((x) => `${x.name} ${Math.abs(x.pct)}%`).join(" · ")}
      </p>
      <p className="mt-2 flex min-w-0 items-start gap-2 text-xs text-muted italic">
        <Glyph name="analyst-doug" size={36} className="shrink-0 rounded-full" />
        <span className="min-w-0 break-words">{analystLine(day)}</span>
      </p>
    </div>
  );
}

/** Put a graded photo in your display case (friends see it on your page). */
function CaseToggle({ specimenId, clear, shown, onChange }: { specimenId: string; clear: boolean; shown: boolean; onChange: (shown: boolean) => void }) {
  const photo = useHuntPhoto(specimenId);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    if (busy || !photo?.url) return;
    setBusy(true);
    setErr(null);
    try {
      const { showInCase } = await import("@/lib/bounty");
      const r = await showInCase({ data: { id: specimenId, clear, show: !shown, image: shown ? "" : photo.url, thumb: shown ? "" : await thumbOf(photo.url) } });
      onChange(r.shown);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" disabled={busy || !photo?.url} onClick={() => void go()} className="rounded-xl border border-white/40 px-4 py-2.5 text-sm disabled:opacity-60">
        {shown ? "In your display case · take it out" : "Put it in your display case"}
      </button>
      {err ? <p className="text-center text-xs text-white/70">{err}</p> : null}
    </>
  );
}

/** Someone's display case: graded slabs in their label look, and plaques for closed cases. */
export function DisplayCase({ friendId, name }: { friendId: string; name: string }) {
  const [box, setBox] = useState<{ look: string; slabs: CaseSlab[] } | null>(null);
  const [plaques, setPlaques] = useState<{ kind: string; at: number }[]>([]);
  useEffect(() => {
    let live = true;
    void import("@/lib/bounty").then(async ({ displayCase, closedCases }) => {
      const [b, p] = await Promise.all([displayCase({ data: { friendId } }).catch(() => null), closedCases({ data: { friendId } }).catch(() => [])]);
      if (!live) return;
      setBox(b);
      setPlaques(p);
    });
    return () => {
      live = false;
    };
  }, [friendId]);
  if (!box?.slabs.length && !plaques.length) return null;
  return (
    <section className="mt-5">
      <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
        {name}'s display case · {(box?.slabs.length ?? 0) + plaques.length}
      </h3>
      {box?.slabs.length ? (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {box.slabs.map((s) => (
            <li key={s.specimenId} className="overflow-hidden rounded-lg border-2 border-line bg-elevated p-1">
              <p className="truncate rounded-sm px-1 py-0.5 text-center font-mono text-[10px] font-bold" style={slabStyle(box.look)}>
                {s.label.replace(/^CAB /, "")}
              </p>
              {s.thumb ? <img src={s.thumb} alt="" className="mt-1 aspect-[3/4] w-full rounded-sm object-cover" /> : null}
              <p className="mt-0.5 truncate text-center text-[11px]">{nameOfKind(s.kind)}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {plaques.length ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {plaques.map((p) => (
            <li key={p.kind} className="rounded-md border border-[#c9a54a] bg-[#c9a54a]/10 px-2 py-1 font-serif text-xs">
              Case closed: {nameOfKind(p.kind)}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

// --- Money history, and the admin view

const REASONS: Record<string, string> = {
  "film-buy": "Bought film",
  "film-sell": "Sold film back",
  coupon: "Drugstore coupon",
  paper: "Photo to the paper",
  bureau: "Photo to the Bureau",
  buy: "Outfitters",
  broke: "Bad luck",
  grading: "Grading",
  counter: "Photo counter",
  "market-buy": "Bought from a friend",
  "market-sell": "Sold to a friend",
  recording: "Night recording",
  bounty: "Wanted poster",
  "hoax-caught": "Hoax caught",
  pet: "Adopted a pet",
  treats: "Pet treats",
  decor: "Furniture",
  "pet-style": "Pet coat or accessory",
  "item-sell": "Sold pet supplies back",
  "goods-sell": "Sold on the Exchange",
  "stock-buy": "Bought shares",
  "stock-sell": "Sold shares",
  "wealth-tax": "Wealth tax",
};

function lineText(l: LedgerLine) {
  if (l.reason === "broke") return (l.ref ?? "").split("|")[1] || "Something broke";
  if (l.reason === "buy" && l.ref) {
    const [kind, id] = l.ref.split(":");
    return `Bought: ${kind === "kit" ? (KIT[id as keyof typeof KIT]?.name ?? id) : kind === "look" ? `${SLAB_LOOKS[id as keyof typeof SLAB_LOOKS]?.name ?? id} label` : (GEAR_NAMES[id as keyof typeof GEAR_NAMES] ?? id)}`;
  }
  return REASONS[l.reason] ?? l.reason;
}

function LedgerList({ lines }: { lines: LedgerLine[] }) {
  return (
    <ul className="mt-1 divide-y divide-line text-sm">
      {lines.map((l, i) => (
        <li key={`${l.at}-${i}`} className="flex items-center gap-2 py-1.5">
          <span className="w-14 shrink-0 text-xs text-faint">{new Date(l.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
          <span className="min-w-0 flex-1 truncate">{lineText(l)}</span>
          {l.film ? <span className="shrink-0 text-xs text-muted">{l.film > 0 ? "+" : ""}{l.film} shots</span> : null}
          {l.amount ? <span className={"w-14 shrink-0 text-right font-medium " + (l.amount > 0 ? "text-accent" : "")}>{l.amount > 0 ? "+" : "−"}{money(Math.abs(l.amount))}</span> : <span className="w-14 shrink-0" />}
        </li>
      ))}
    </ul>
  );
}

/** Your last money moves. */
function MoneyHistory() {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<LedgerLine[] | null>(null);
  useEffect(() => {
    if (!open || lines) return;
    void import("@/lib/bounty")
      .then(({ myLedger }) => myLedger())
      .then(setLines)
      .catch(() => setLines([]));
  }, [open, lines]);
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">Money history</span>
        <span className="text-sm text-muted">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? lines === null ? <p className="mt-2 text-sm text-muted">Loading…</p> : lines.length ? <LedgerList lines={lines} /> : <p className="mt-2 text-sm text-muted">Nothing yet.</p> : null}
    </div>
  );
}

/** Admins only (ADMIN_EMAILS on the server): money in the game, where it came from, top earners, speed-limit hits, a player's history. */
function EconomyAdmin() {
  const [report, setReport] = useState<EconomyReport | null>(null);
  const [email, setEmail] = useState("");
  const [who, setWho] = useState<{ cash: number; film: number; lines: LedgerLine[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void import("@/lib/bounty")
      .then(({ economyReport }) => economyReport())
      .then(setReport)
      .catch(() => {});
  }, []);
  if (!report?.admin) return null;
  async function look() {
    setErr(null);
    setWho(null);
    try {
      const { adminLedger } = await import("@/lib/bounty");
      setWho(await adminLedger({ data: { email } }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't look that up.");
    }
  }
  return (
    <div className="rounded-card border border-dashed border-accent bg-surface p-3">
      <p className="text-xs font-semibold tracking-wide text-accent uppercase">Economy · admin</p>
      <p className="mt-1 text-sm">
        {money(report.cash ?? 0)} in {report.wallets} wallets · {Math.round((report.film ?? 0) / ROLL)} rolls of film out there
      </p>
      <p className="mt-3 text-xs font-semibold text-muted uppercase">Last 7 days</p>
      <ul className="mt-1 grid gap-0.5 text-sm">
        {(report.week ?? []).map((r) => (
          <li key={r.reason} className="flex justify-between gap-2">
            <span>{REASONS[r.reason] ?? r.reason} · {r.n}</span>
            <span className={r.amount > 0 ? "text-accent" : ""}>{r.amount > 0 ? "+" : r.amount < 0 ? "−" : ""}{money(Math.abs(r.amount))}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs font-semibold text-muted uppercase">Top earners · 7 days</p>
      <ul className="mt-1 grid gap-0.5 text-sm">
        {(report.earners ?? []).map((r) => (
          <li key={r.email} className="flex justify-between gap-2">
            <button type="button" onClick={() => setEmail(r.email)} className="min-w-0 truncate text-left underline-offset-2 hover:underline">{r.name || r.email}</button>
            <span>+{money(r.earned)} · has {money(r.cash)}</span>
          </li>
        ))}
      </ul>
      {report.blocked?.length ? (
        <>
          <p className="mt-3 text-xs font-semibold text-muted uppercase">Hit the speed limits</p>
          <ul className="mt-1 grid gap-0.5 text-sm">
            {report.blocked.map((r) => (
              <li key={r.email + r.action} className="flex justify-between gap-2">
                <button type="button" onClick={() => setEmail(r.email)} className="min-w-0 truncate text-left">{r.email}</button>
                <span>{r.action} ×{r.tries}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="mt-3 flex gap-2">
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="player's email" aria-label="Player's email" className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-sm" />
        <button type="button" disabled={!email.trim()} onClick={() => void look()} className="h-10 rounded-lg border border-ink px-3 text-sm font-semibold disabled:border-line disabled:text-faint">
          Look up
        </button>
      </div>
      {err ? <p className="mt-2 text-sm text-accent">{err}</p> : null}
      {who ? (
        <>
          <p className="mt-2 text-sm">
            Has {money(who.cash)} · {filmText(who.film)}
          </p>
          <LedgerList lines={who.lines} />
        </>
      ) : null}
    </div>
  );
}

/** This week's wanted posters. */
function WantedBoard() {
  const where = useWallet((s) => s.where);
  const [posters, setPosters] = useState<(Bounty & { paid: boolean })[] | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/bounty")
      .then(({ wantedPosters }) => wantedPosters({ data: { state: where.state } }))
      .then((r) => live && setPosters(r.posters))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [where.state]);
  if (!posters?.length) return null;
  const days = 7 - ((marketDay() + 3) % 7);
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Wanted this week</p>
        <p className="text-xs text-faint">new posters in {days} {days === 1 ? "day" : "days"}</p>
      </div>
      <ul className="mt-2 grid min-w-0 gap-2">
        {posters.map((b) => (
          <li key={b.id} className={"flex min-w-0 items-center gap-3 rounded-lg border-2 border-dashed px-3 py-2 " + (b.paid ? "border-line opacity-60" : "border-[#c9a54a]")}>
            <span className="shrink-0">{b.from === "bureau" ? <Glyph name="bureau-seal" emoji="🔏" size={32} /> : <Glyph name="newspaper" emoji="📰" size={32} />}</span>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[15px] font-medium leading-tight">{b.title}</span>
              <span className="block break-words text-xs text-muted">{b.from === "bureau" ? "The Bureau" : where.paper || "Your local paper"}{b.paid ? " · paid you" : " · turn one in from a photo's Sell"}</span>
            </span>
            <span className="shrink-0 font-serif text-lg">{b.paid ? "✓" : money(b.reward)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Your credibility: what buyers pay you. */
function Credibility() {
  const wallet = useWallet((s) => s.wallet);
  if (!wallet) return null;
  const x = credX(wallet.cred);
  return (
    <div className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Credibility</p>
        <p className="mt-0.5 text-[15px]">
          <b>{credName(wallet.cred)}</b> · {wallet.cred}/100
        </p>
        <p className="text-xs text-muted">Buyers pay you ×{x}. Honest sales build it; a hoax that's caught costs you.</p>
      </div>
      <div className="h-2 w-20 shrink-0 overflow-hidden rounded-full bg-elevated" aria-hidden>
        <div className="h-full bg-accent" style={{ width: `${wallet.cred}%` }} />
      </div>
    </div>
  );
}

/** Stage a hoax photo (a costume from the outfitters): it sells like the real thing, until someone notices. */
function HoaxWorkshop() {
  const wallet = useWallet((s) => s.wallet);
  const [kind, setKind] = useState("");
  const [staging, setStaging] = useState<{ id: string; kind: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!wallet?.kit.includes("costume")) return null;
  const options = SHOWN_CREATURES.filter((c) => !c.sacred);
  const creature = staging ? creatureById.get(staging.kind) : undefined;
  async function stage() {
    if (busy || !kind) return;
    setBusy(true);
    setNote(null);
    try {
      const { createHoax } = await import("@/lib/bounty");
      const r = await createHoax({ data: { kind } });
      useWallet.getState().set(r.wallet);
      setStaging({ id: r.id, kind });
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-card border border-dashed border-line bg-surface p-3">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Hoax workshop</p>
      <p className="mt-1 text-sm">You've got a cheap costume. Pick what to fake, then go take the picture.</p>
      <div className="mt-2 flex gap-2">
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="What to fake" className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-sm">
          <option value="">Fake a…</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="button" disabled={!kind || busy} onClick={() => void stage()} className="h-11 rounded-lg border border-ink px-3 text-sm font-semibold disabled:border-line disabled:text-faint">
          Stage it
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">Buyers catch some (graders catch most). Caught, your credibility drops and the photo's worthless.</p>
      {note ? <p className="mt-2 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
      {staging && creature ? (
        <CryptidCamera
          creature={creature}
          seed={`${staging.id}|hoax`}
          onClose={() => {
            setStaging(null);
            setNote("You walked off with the costume still on. It's used up.");
          }}
          onFled={() => {
            setStaging(null);
            setNote("Your buddy in the suit tripped. The costume's ruined.");
          }}
          onSnap={async (photo) => {
            try {
              await saveHuntPhoto(staging.id, { ...photo, bought: { from: "you (staged)", price: 0, at: Date.now(), kind: staging.kind } });
              const { filePhoto } = await import("@/lib/bounty");
              await filePhoto({ data: { id: staging.id, clear: photo.clear, ...(photo.shot ?? {}) } });
              setNote("Staged. It's in your collection, looking very convincing.");
              setStaging(null);
              return true;
            } catch {
              return false;
            }
          }}
        />
      ) : null}
    </div>
  );
}

// --- Case files

/** A creature's case file: the five pieces of evidence, and closing it. */
export function CaseFile({ creature, specimens }: { creature: { id: string; name: string; origin?: string; first?: string; home?: string; legend: string }; specimens: import("@/lib/cryptids").Specimen[] }) {
  const shelf = useShelfLite();
  const [have, setHave] = useState<Set<string> | null>(null);
  const [closed, setClosed] = useState<boolean | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    const jars = new Set((shelf ?? []).filter((r) => r.found > 0).map((r) => r.kind.replace(/^lab:/, "")));
    void import("@/lib/case-files")
      .then(({ evidenceFor }) => evidenceFor(creature.id, specimens, jars))
      .then((h) => live && setHave(h));
    void import("@/lib/bounty")
      .then(({ closedCases }) => closedCases({ data: {} }))
      .then((list) => live && setClosed(list.some((c) => c.kind === creature.id)))
      .catch(() => live && setClosed(false));
    return () => {
      live = false;
    };
  }, [creature.id, specimens, shelf]);
  async function close() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const { closeCase } = await import("@/lib/bounty");
      await closeCase({ data: { kind: creature.id, lab: TEST_APP || specimens.some((sp) => sp.test) } });
      setClosed(true);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "The case won't close yet.");
    } finally {
      setBusy(false);
    }
  }
  if (!have) return null;
  const { EVIDENCE } = caseFilesSync;
  const all = EVIDENCE.every((e) => have.has(e.id));
  return (
    <section className="mt-6 rounded-xl border-2 border-dashed border-line p-3">
      <h3 className="flex items-center justify-between text-xs font-semibold tracking-wide text-muted uppercase">
        <span>Case file · {EVIDENCE.filter((e) => have.has(e.id)).length} of 5</span>
        {closed ? <span className="rounded bg-accent px-1.5 py-0.5 text-accent-ink">CASE CLOSED</span> : null}
      </h3>
      <ul className="mt-2 grid gap-1 text-sm">
        {EVIDENCE.map((e) => (
          <li key={e.id} className="flex items-center gap-2">
            <span aria-hidden className={have.has(e.id) ? "text-accent" : "text-faint"}>
              {have.has(e.id) ? "✔" : "○"}
            </span>
            <span className={have.has(e.id) ? "" : "text-muted"}>{e.name}</span>
            {!have.has(e.id) ? <span className="text-xs text-faint">· {e.how}</span> : null}
          </li>
        ))}
      </ul>
      {closed ? (
        <div className="mt-3 rounded-lg bg-elevated p-3 text-sm">
          <p className="font-serif text-lg">The full file: {creature.name}</p>
          {creature.origin ? <p className="mt-1"><span className="text-muted">Origin:</span> {creature.origin}</p> : null}
          {creature.first ? <p><span className="text-muted">First reported:</span> {creature.first}</p> : null}
          {creature.home ? <p><span className="text-muted">Where it's told:</span> {creature.home}</p> : null}
          <p className="mt-1 text-xs text-muted">A plaque for it hangs in your display case.</p>
        </div>
      ) : all ? (
        <button type="button" disabled={busy} onClick={() => void close()} className="mt-3 h-11 w-full rounded-full bg-accent text-sm font-semibold text-accent-ink disabled:opacity-60">
          Close the case
        </button>
      ) : null}
      {note ? <p className="mt-2 text-xs text-accent">{note}</p> : null}
    </section>
  );
}


/** The Shelf's jars (found ever), lightly: loaded once. */
function useShelfLite() {
  const [relics, setRelics] = useState<{ kind: string; found: number }[] | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/hunt")
      // Lab jars only exist in the test app.
      .then(({ huntShelf }) => huntShelf({ data: { lab: true } }))
      .then((s) => live && setRelics(s.relics))
      .catch(() => live && setRelics([]));
    return () => {
      live = false;
    };
  }, []);
  return relics;
}

/** Share alerts, on or off. */
function ShareAlertsToggle() {
  const [on, setOn] = useState(true);
  const [pct, setPct] = useState(3);
  useEffect(() => {
    void import("@/lib/share-alerts").then(({ shareAlertsOn, alertPct }) => {
      setOn(shareAlertsOn());
      setPct(alertPct());
    });
  }, []);
  const resched = async (next: boolean) => {
    const { useExchange } = await import("@/lib/exchange-store");
    const held = (useExchange.getState().portfolio?.holdings ?? []).map((h) => ({ sym: h.sym, shares: h.shares }));
    const { setShareAlerts } = await import("@/lib/share-alerts");
    await setShareAlerts(next, held);
  };
  return (
    <div className="rounded-card border border-line bg-surface p-3 text-sm">
    <label className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Share alerts</span>
        <span className="block text-xs text-muted">A notification when a stock you own is up or down {pct}% on the day (and again at {pct * 2}%), and at the close after a big day. No need to keep the app open.</span>
      </span>
      <input
        type="checkbox"
        aria-label="Share alerts"
        checked={on}
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          void resched(next);
        }}
        className="size-5 accent-[var(--color-accent)]"
      />
    </label>
    {on ? (
      <div className="mt-2 flex items-center gap-1.5" role="radiogroup" aria-label="Alert me at">
        <span className="mr-1 text-xs text-muted">Alert me at</span>
        {[2, 3, 5].map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={pct === v}
            onClick={async () => {
              setPct(v);
              (await import("@/lib/share-alerts")).setAlertPct(v);
              void resched(true);
            }}
            className={"h-8 rounded-full px-3 text-[13px] " + (pct === v ? "bg-ink font-medium text-bg" : "border border-line text-muted")}
          >
            {v}%
          </button>
        ))}
      </div>
    ) : null}
    </div>
  );
}

/** The daily heads-up, on or off. */
function DailyToggle() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    void import("@/lib/hunt-daily").then(({ dailyOn }) => setOn(dailyOn()));
  }, []);
  return (
    <label className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Daily heads-up</span>
        <span className="block text-xs text-muted">One notification in the early evening when the sky, the weather or the market has something for you.</span>
      </span>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          void import("@/lib/hunt-daily").then(({ setDaily }) => setDaily(next));
          try {
            localStorage.removeItem("hunt-daily-at");
          } catch {
            /* fine */
          }
        }}
        className="size-5 accent-[var(--color-accent)]"
      />
    </label>
  );
}

// --- Field station

/** A field station, inline: yours (no friendId; pick its look) or a friend's. */
export function StationView({ friendId }: { friendId: string }) {
  const [st, setSt] = useState<Station | null>(null);
  const wallet = useWallet((s) => s.wallet);
  useEffect(() => {
    let live = true;
    void import("@/lib/bounty")
      .then(({ fieldStation }) => fieldStation({ data: { friendId } }))
      .then((r) => live && setSt(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [friendId, wallet?.station]);
  const look = STATIONS[st?.look ?? wallet?.station ?? "tent"] ?? STATIONS.tent;
  const t = st?.trophies;
  return (
    <div className="rounded-card p-4 text-white" style={{ background: look.bg }}>
      {!st ? (
        <p className="text-sm text-white/70">Unlocking the door…</p>
      ) : (
        <>
          <div className="grid justify-items-center text-center">
            <Glyph name={`station-${st.look}`} emoji={look.emoji} size={110} />
            <h2 className="mt-2 font-serif text-2xl">{friendId ? `${st.name}'s ${look.name.toLowerCase()}` : `Your ${look.name.toLowerCase()}`}</h2>
            <p className="text-sm text-white/70">
              {credName(st.cred)} cryptozoologist · credibility {st.cred}
            </p>
          </div>
          {t ? (
            <ul className="mt-4 grid grid-cols-3 gap-2 text-center">
              {(
                [
                  ["Catches", t.catches],
                  ["Kinds", t.kinds],
                  ["Legendaries", t.legends],
                  ["Group hunts", t.groups],
                  ["Cases closed", t.cases],
                  ["Best grade", t.bestGrade ?? "–"],
                ] as [string, number | string][]
              ).map(([label, n]) => (
                <li key={label} className="rounded-lg bg-white/10 px-2 py-2">
                  <p className="font-serif text-2xl">{n}</p>
                  <p className="text-[11px] text-white/70">{label}</p>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-2">
            <DisplayCase friendId={friendId} name={friendId ? st.name.split(" ")[0] || st.name : "Your"} />
            {t && t.recordings ? <p className="mt-3 text-xs text-white/70">📼 {t.recordings} night {t.recordings === 1 ? "recording" : "recordings"} with something on the tape.</p> : null}
          </div>
          {!friendId && wallet ? (
            <div className="mt-4">
              <p className="text-xs font-semibold tracking-wide text-white/70 uppercase">The look</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {wallet.stations.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={wallet.station === k}
                    onClick={() => void import("@/lib/bounty").then(({ setStation }) => setStation({ data: { station: k } })).then((w) => useWallet.getState().set(w)).catch(() => {})}
                    className={"rounded-full border px-3 py-1.5 text-sm " + (wallet.station === k ? "border-white bg-white/20" : "border-white/30")}
                  >
                    {STATIONS[k]?.emoji} {STATIONS[k]?.name ?? k}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-white/60">More looks at the outfitters (Money › Shops).</p>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** Visiting a friend's field station: their station, pet and room. */
export function FieldStation({ friendId, name, onClose }: { friendId: string; name: string; onClose: () => void }) {
  return createPortal(
    <div role="dialog" aria-label="Field station" className="fixed inset-0 z-[78] flex flex-col overflow-x-hidden overflow-y-auto bg-[#141814] text-white">
      <div className="safe-top flex items-center gap-3 px-4 py-3">
        <p className="min-w-0 flex-1 truncate text-sm text-white/70">Visiting</p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-white/10">
          <X className="size-5" />
        </button>
      </div>
      <div className="px-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <StationView friendId={friendId} />
        <FriendDen friendId={friendId} name={name} />
      </div>
    </div>,
    document.body,
  );
}

/** Pet coats and accessories: market goods. Buy at today's price, sell back for 85%, or list for friends. */
function PetSupplies() {
  const wallet = useWallet((s) => s.wallet);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [listing, setListing] = useState<string | null>(null);
  const [ask, setAsk] = useState("");
  if (!wallet || !Object.keys(wallet.prices).some((k) => k.startsWith("pet"))) return null;
  async function run(fn: () => Promise<import("@/lib/bounty").Wallet>, done: string) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      useWallet.getState().set(await fn());
      setNote(done);
      void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-card border border-line bg-surface">
      <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Pet supplies</p>
      <p className="px-3 text-xs text-muted">Coats and accessories for your pets. Prices change daily; they sell back for a bit less, or list them for friends.</p>
      <ul className="mt-1 divide-y divide-line">
        {STYLE_ITEMS.map((st) => {
          const have = wallet.styles[st.item] ?? 0;
          const price = wallet.prices[st.item] ?? st.list;
          return (
            <li key={st.item} className="px-3 py-2.5">
              <div className="flex items-center gap-3">
                <Glyph name={`style-${st.id}`} emoji={st.emoji} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{st.name}</span>
                  <span className="block text-xs text-muted">
                    {have ? `You have ${have}` : "None yet"} · sells back for {money(wallet.sellPrices[st.item] ?? 0)}
                    {LUXURY_LEVEL(st.item) ? <b className="text-[#c9a54a]"> · level {LUXURY_LEVEL(st.item)}+</b> : null}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy || wallet.cash < price}
                  onClick={() => void run(async () => (await import("@/lib/bounty")).buyItem({ data: { item: st.item } }), `Bought: ${st.name}. Dress your pet in the Station tab.`)}
                  className="h-9 shrink-0 rounded-lg border border-ink px-2.5 text-sm font-semibold disabled:border-line disabled:text-faint"
                >
                  {money(price)}
                </button>
              </div>
              {have ? (
                <div className="mt-2 flex flex-wrap gap-2 pl-11">
                  <button type="button" disabled={busy} onClick={() => void run(async () => (await import("@/lib/bounty")).sellItem({ data: { item: st.item } }), `Sold back: ${st.name}.`)} className="h-8 rounded-lg border border-line px-2.5 text-xs">
                    Sell back · {money(wallet.sellPrices[st.item] ?? 0)}
                  </button>
                  {listing === st.item ? (
                    <span className="flex items-center gap-1">
                      <label className="flex h-8 w-20 items-center rounded-lg border border-line px-2 text-xs">
                        $<input inputMode="numeric" aria-label={`Price for ${st.name}`} value={ask} onChange={(e) => setAsk(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full bg-transparent outline-none" />
                      </label>
                      <button
                        type="button"
                        disabled={busy || !Number(ask)}
                        onClick={() => void run(async () => (await import("@/lib/bounty")).listItem({ data: { item: st.item, price: Number(ask) } }), `Listed for your friends at ${money(Number(ask))}.`).then(() => setListing(null))}
                        className="h-8 rounded-lg border border-ink px-2.5 text-xs font-semibold"
                      >
                        List
                      </button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => (setListing(st.item), setAsk(String(Math.round(price * 1.1))))} className="h-8 rounded-lg border border-line px-2.5 text-xs">
                      List for friends
                    </button>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {note ? <p className="mx-3 mb-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
    </div>
  );
}

/** The pet shop (market prices, daily): adopt a pet, dogs and cats by breed. */
function PetShop() {
  const wallet = useWallet((s) => s.wallet);
  const [name, setName] = useState("");
  const [pick, setPick] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!wallet) return null;
  const day = marketDay();
  async function adopt(species: Species, breed: string | null, label: string) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const { adoptPet } = await import("@/lib/pets");
      const den = await adoptPet({ data: { species, breed, name } });
      const { useDen } = await import("@/lib/hunt-den");
      useDen.getState().set(den);
      void loadWallet();
      setNote(`Welcome home, ${name || label}! Meet them in the Station tab.`);
      setName("");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-card border border-line bg-surface">
      <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Pet shop</p>
      <p className="px-3 text-xs text-muted">Prices change daily. Up to six pets; one comes along on hunts.</p>
      <label className="mx-3 mt-2 flex h-10 items-center gap-2 rounded-lg border border-line px-2 text-sm">
        <span className="text-muted">Name:</span>
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} placeholder="(you can change it)" className="min-w-0 flex-1 bg-transparent outline-none" aria-label="New pet's name" />
      </label>
      <ul className="mt-1 divide-y divide-line">
        {SPECIES.map((sp) => {
          const breeds = BREEDS[sp];
          const breed = breeds ? (breeds.find((b) => b.id === pick[sp]) ?? breeds[0]!) : null;
          const price = petShopPrice(sp, breed?.id, day);
          const label = breed?.name ?? PETS[sp].name;
          return (
            <li key={sp} className="px-3 py-2.5">
              <div className="flex items-center gap-3">
                <PetPortrait pet={{ species: sp, breed: breed?.id, coat: "natural", accessory: "none" }} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{label}</span>
                  <span className="block text-xs text-muted">{PETS[sp].boost}</span>
                  {breed && BREED_PERK[breed.id] ? <span className="mt-0.5 block text-xs text-accent">{breed.name}: {BREED_PERK[breed.id]!.perk}</span> : null}
                </span>
                <button type="button" disabled={busy || wallet.cash < price} onClick={() => void adopt(sp, breed?.id ?? null, label)} className="h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint">
                  {money(price)}
                </button>
              </div>
              {breeds ? (
                <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
                  {breeds.map((b) => (
                    <button key={b.id} type="button" aria-pressed={breed?.id === b.id} onClick={() => setPick((cur) => ({ ...cur, [sp]: b.id }))} className={"shrink-0 rounded-full border px-2.5 py-1 text-xs " + (breed?.id === b.id ? "border-accent" : "border-line")}>
                      {b.name} · {money(petShopPrice(sp, b.id, day))}
                    </button>
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {note ? <p className="mx-3 mb-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
    </div>
  );
}
