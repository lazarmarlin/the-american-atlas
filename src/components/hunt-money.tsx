/**
 * Cryptid Hunt money: your Bounty Bucks and film (in the bag), and selling a
 * catch's photo (in the photo viewer). Prices and rules: src/lib/photo-market.ts.
 */
import { useEffect, useState } from "react";
import type { PhotoOffers } from "@/lib/bounty";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { keepSlab, markPhotoSold } from "@/lib/hunt-photos";
import type { PhotoCard } from "@/lib/bounty";
import { CASH, COUNTER_FEE, COUNTER_MAX, filmText, KIT, KIT_KINDS, money, ROLL, type Price } from "@/lib/photo-market";
import { lastKnownFix, readDeviceLocation } from "@/lib/nearby";
import { GEAR_GLYPHS, GEAR_KINDS, GEAR_NAMES } from "@/lib/hunt-supplies";
import { mishapLog } from "@/lib/hunt-mishaps";

/** Fourteen days of film prices, as a little line. */
function FilmChart({ prices }: { prices: number[] }) {
  const w = 140;
  const h = 36;
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const pts = prices.map((p, i) => `${((i / (prices.length - 1)) * w).toFixed(1)},${(h - 3 - ((p - lo) / Math.max(1, hi - lo)) * (h - 6)).toFixed(1)}`).join(" ");
  const last = pts.split(" ").at(-1)!.split(",");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Film price, last ${prices.length} days: ${money(lo)} to ${money(hi)}`}>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-muted" />
      <circle cx={last[0]} cy={last[1]} r="3" className="fill-accent" />
    </svg>
  );
}

/** The bag's Money tab: cash, film, and the film market. */
export function MoneyPanel() {
  const wallet = useWallet((s) => s.wallet);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadWallet();
  }, []);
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
    <section className="mt-4 grid gap-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-card border border-line bg-surface p-3">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">{CASH}</p>
          <p className="mt-1 font-serif text-3xl">{money(wallet.cash)}</p>
        </div>
        <div className="rounded-card border border-line bg-surface p-3">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Film</p>
          <p className="mt-1 font-serif text-xl leading-tight">{filmText(wallet.film)}</p>
          <p className="text-xs text-muted">{wallet.film} shots · a roll is {ROLL}</p>
        </div>
      </div>
      <div className="rounded-card border border-line bg-surface p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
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
          <p className="text-sm">Out of film and short on cash? The drugstore has a coupon for one free roll (every 3 days).</p>
          <button type="button" disabled={busy} onClick={() => void run("coupon")} className="mt-2 h-11 w-full rounded-lg bg-accent text-sm font-semibold text-accent-ink">
            Use the coupon
          </button>
        </div>
      ) : null}
      {note ? <p className="rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
      <Outfitters />
      <BadLuck />
      <p className="text-xs text-muted">Earn {CASH} by selling your catch photos: open one in Your catches and tap Sell. The creature stays in your guide.</p>
    </section>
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
  async function sell(to: "bureau" | "paper") {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const { sellPhoto } = await import("@/lib/bounty");
      const r = await sellPhoto({ data: { id: specimenId, clear, state, to, paper } });
      await markPhotoSold(specimenId, { to: r.to, amount: r.amount, at: Date.now() });
      void loadWallet();
      setDone(`Sold to ${r.to} for ${money(r.amount)}. You have ${money(r.cash)}.`);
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
  if (!wallet) return null;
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
  const row = (item: string, emoji: string, name: string, what: string, have: string | null, can: boolean) => (
    <li key={item} className="flex items-center gap-3 px-3 py-2.5">
      <span className="text-2xl" aria-hidden>
        {emoji}
      </span>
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
  return (
    <div className="rounded-card border border-line bg-surface">
      <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Outfitters</p>
      <p className="px-3 text-xs text-muted">Prices change daily. Kit breaks now and then, more in bad weather.</p>
      <ul className="mt-1 divide-y divide-line">
        {KIT_KINDS.map((k) => {
          const owned = wallet.kit.includes(k);
          return row(`kit:${k}`, KIT[k].emoji, KIT[k].name, KIT[k].what, owned ? "You have one" : null, !owned);
        })}
        {GEAR_KINDS.map((g) => {
          const have = wallet.gear[g] ?? 0;
          return row(`gear:${g}`, GEAR_GLYPHS[g], GEAR_NAMES[g], "Bag gear (also free at places around town).", `In your bag: ${have} of ${wallet.gearCap}`, have < wallet.gearCap);
        })}
      </ul>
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
        <p className="text-center text-sm text-white/85">At the Cryptozoological Authentication Bureau. Back in about {hours} {hours === 1 ? "hour" : "hours"}.</p>
      ) : card.grade != null ? (
        <>
          <p className="text-center text-sm text-white/85">
            Graded <b>{card.label}</b>
            {card.enhanced ? " · enhanced" : ""}. It sells by its grade now.
          </p>
          <button type="button" disabled={busy} onClick={() => void crack()} className="rounded-xl border border-white/40 px-4 py-2.5 text-sm disabled:opacity-60">
            {sure ? "Tap again: crack the slab (the grade's gone)" : "Crack the slab and send it again"}
          </button>
        </>
      ) : (
        <>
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
