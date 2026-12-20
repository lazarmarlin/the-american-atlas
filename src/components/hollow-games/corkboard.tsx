/**
 * Squatchslist, as index cards pinned to the corkboard at Luann's: a coloured pin for each section, a
 * card pulled forward to read, and buying or filling a wanted card right there. Posting your own, your
 * posts and the post office open the full Squatchslist (the same one the station's computer shows).
 */
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { loadWallet } from "@/lib/hunt-wallet";
import { saveHuntPhoto } from "@/lib/hunt-photos";
import { BUY_SECTIONS, money, sectionById, type Section } from "@/lib/squatch";
import type { SqBoard, SqPost } from "@/lib/squatch-desk";
import type { HuntBag } from "@/lib/hunt";
import { useBackClose } from "@/lib/sheet-back";
import { CARD, GameFrame, INK, MUTED, PAPER, Toast } from "@/components/hollow-games/frame";
import * as sfx from "@/lib/sfx";

const Squatchslist = lazy(() => import("@/components/hunt-squatchslist").then((m) => ({ default: m.Squatchslist })));

const PIN: Record<Section, string> = { sale: "#c0392b", photos: "#2f6a9a", furniture: "#8a6a4a", pets: "#e2b15a", recipes: "#d97a2b", wanted: "#3f5a3c", free: "#8e5bb5", missed: "#d97aa0", community: "#5d646b" };
const TABS: (Section | "all")[] = ["all", "sale", "wanted", "photos", "pets", "furniture", "recipes", "free", "missed", "community"];
const tabName = (t: Section | "all") => (t === "all" ? "Everything" : sectionById.get(t)!.name.replace(/^./, (c) => c.toUpperCase()));
const showsPrice = (p: SqPost) => Boolean(sectionById.get(p.section)?.item) && !(p.joke && p.npc && p.price === 0 && p.section !== "free");
const desk = () => import("@/lib/squatch-desk");

function bagCount(bag: HuntBag | null, item: string) {
  if (!bag) return 0;
  if (item.startsWith("gear:")) return (bag.gear as Record<string, number>)[item.slice(5)] ?? 0;
  if (item.startsWith("ing:")) return (bag.ingredients as Record<string, number>)[item.slice(4)] ?? 0;
  if (item.startsWith("bait:")) return bag.bait[item.slice(5)] ?? 0;
  if (item.startsWith("spec:")) return bag.specials[item.slice(5)] ?? 0;
  return 0;
}

export function Corkboard({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Section | "all">("all");
  const [board, setBoard] = useState<SqBoard | null>(null);
  const [bag, setBag] = useState<HuntBag | null>(null);
  const [open, setOpen] = useState<SqPost | null>(null);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const load = useCallback((s: Section | "all") => {
    setBoard(null);
    void desk()
      .then(({ sqBoard }) => sqBoard({ data: { section: s === "all" ? null : s } }))
      .then(setBoard)
      .catch(() => setToast("Squatchslist is down. Probably a squirrel in the server."));
    void import("@/lib/hunt").then(({ huntBag }) => huntBag().then(setBag)).catch(() => {});
  }, []);
  useEffect(() => load(tab), [load, tab]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);
  const act = async (fn: () => Promise<SqBoard>) => {
    setBusy(true);
    try {
      const b = await fn();
      if (b.bought) await saveHuntPhoto(b.bought.specimenId, { url: b.bought.image, clear: b.bought.clear, odds: 0, at: Date.now(), bought: { from: b.bought.from, price: b.bought.price, at: Date.now(), kind: b.bought.kind } });
      if (b.boughtPet) void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
      sfx.cash();
      setToast(b.note ?? "Done. Luann tears off a strip for you.");
      setOpen(null);
      load(tab);
      void loadWallet();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };
  const posts = (board?.posts ?? []).slice(0, 40);
  return (
    <GameFrame title="Squatchslist" sub="The corkboard at Luann's" keeper={{ who: "Luann", says: "Pin it up, tear a strip off, don't take the pushpins. That's the only rule.", mark: "L", tint: "#8a3b2e" }} onBack={onBack}>
      <div role="tablist" aria-label="Sections" className="flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className="flex h-[34px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3 text-[12.5px] font-semibold" style={{ borderColor: INK, background: tab === t ? INK : "transparent", color: tab === t ? PAPER : INK }}>
            {t !== "all" ? <span aria-hidden className="size-2.5 rounded-full" style={{ background: PIN[t] }} /> : null}
            {tabName(t)}
          </button>
        ))}
      </div>
      {board?.pickups.length ? (
        <button type="button" onClick={() => setFull(true)} className="mx-2.5 mb-1.5 shrink-0 rounded-md px-3 py-2 text-left text-[13px]" style={{ background: "#fff8c4", border: "1px solid #e3d48a" }}>
          📦 {board.pickups.length === 1 ? "1 thing is" : `${board.pickups.length} things are`} waiting at the post office. Tap to pick up.
        </button>
      ) : null}
      <main className="relative mx-2.5 mb-2 min-h-0 flex-1 overflow-y-auto rounded-md border-[7px] p-2.5 [scrollbar-width:none]" style={{ borderColor: "#7a5530", backgroundColor: "#c49a66", backgroundImage: "radial-gradient(circle at 30% 40%, rgba(90,60,30,.25) 0 1.4px, transparent 2px), radial-gradient(circle at 70% 70%, rgba(255,240,210,.2) 0 1px, transparent 2px)", backgroundSize: "21px 17px, 27px 23px", boxShadow: "inset 0 2px 8px rgba(0,0,0,.3)" }}>
        {!board ? <p className="p-6 text-center text-sm">Reading the board…</p> : !posts.length ? <p className="p-6 text-center text-sm">Nothing pinned here yet. Be the first.</p> : null}
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 pt-1.5 pb-14">
          {posts.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setOpen(p)}
              aria-label={`${p.title}${showsPrice(p) ? `, ${money(p.price)}` : ""}, from ${p.mine ? "you" : p.name}`}
              className="relative px-2.5 pt-3 pb-2 text-left"
              style={{ background: CARD, boxShadow: "1px 3px 5px rgba(0,0,0,.35)", transform: `rotate(${[-2.5, 2, 1.2, -1.6, 2.4, -1][i % 6]}deg)` }}
            >
              <span aria-hidden className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rounded-full" style={{ background: PIN[p.section], boxShadow: "0 2px 2px rgba(0,0,0,.4)" }} />
              {p.pic ? (
                <span className="mb-1 block">
                  <Glyph name={p.pic} emoji={p.emoji} size={30} paper />
                </span>
              ) : null}
              <span className="font-hand line-clamp-3 block text-[18px] leading-[1.05]" style={{ color: "#1f2a44" }}>
                {p.title}
              </span>
              <span className="mt-1 flex items-center justify-between gap-1 text-[12px]" style={{ color: MUTED }}>
                <span className="truncate">— {p.mine ? "you" : p.name}</span>
                {showsPrice(p) ? (
                  <b className="font-hand shrink-0 text-[18px]" style={{ color: "#b0302a" }}>
                    {p.price ? money(p.price) : "free"}
                  </b>
                ) : null}
              </span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setFull(true)} className="sticky bottom-0 float-right h-11 rounded-full px-4 font-semibold" style={{ background: INK, color: PAPER, boxShadow: "0 3px 6px rgba(0,0,0,.35)" }}>
          + Pin a card · your posts
        </button>
      </main>
      {open ? <Card post={open} busy={busy} have={open.item ? bagCount(bag, open.item) : 0} onClose={() => setOpen(null)} onBuy={() => void act(async () => (await desk()).sqBuy({ data: { id: open.id } }))} onFill={() => void act(async () => (await desk()).sqFill({ data: { id: open.id } }))} onMore={() => (setOpen(null), setFull(true))} /> : null}
      {full ? <FullList onClose={() => (setFull(false), load(tab))} /> : null}
      <Toast text={toast} />
    </GameFrame>
  );
}

/** One card, pulled off the board to read. */
function Card({ post, busy, have, onClose, onBuy, onFill, onMore }: { post: SqPost; busy: boolean; have: number; onClose: () => void; onBuy: () => void; onFill: () => void; onMore: () => void }) {
  useBackClose(onClose);
  const sale = BUY_SECTIONS.includes(post.section);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-5" style={{ background: "rgba(42,38,32,.5)" }} onClick={onClose}>
      <div role="dialog" aria-label={post.title} onClick={(e) => e.stopPropagation()} className="relative max-h-full w-full max-w-[360px] overflow-y-auto px-4 pt-4 pb-3.5" style={{ background: CARD, color: INK, boxShadow: "0 10px 30px rgba(0,0,0,.4)", transform: "rotate(1deg)", backgroundImage: "repeating-linear-gradient(transparent 0 25px, #c8d6e6 25px 26px)", backgroundPosition: "0 44px" }}>
        <p className="text-[12px] font-semibold tracking-wide uppercase" style={{ color: MUTED }}>
          {sectionById.get(post.section)!.name}
        </p>
        <p className="font-hand mt-1 text-[27px] leading-[1.05]" style={{ color: "#1f2a44" }}>
          {post.title}
        </p>
        <p className="font-hand mt-2 text-[20px] leading-tight whitespace-pre-line" style={{ color: "#1f2a44" }}>
          {post.body}
        </p>
        {post.detail ? <p className="mt-1.5 text-[12.5px]">{post.detail}</p> : null}
        <p className="mt-2 text-[12px]" style={{ color: MUTED }}>
          Pinned by {post.mine ? "you" : post.name}
          {showsPrice(post) ? ` · ${post.price ? money(post.price) : "free"}` : ""}
          {post.qty > 1 ? ` · ${post.qty} of them` : ""}
        </p>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={onClose} className="h-[46px] flex-1 rounded-full border-2 font-semibold" style={{ borderColor: INK, background: CARD }}>
            Leave it up
          </button>
          {post.mine ? (
            <button type="button" onClick={onMore} className="h-[46px] flex-[1.3] rounded-full font-semibold" style={{ background: INK, color: PAPER }}>
              Your post
            </button>
          ) : post.joke ? null : sale ? (
            <button type="button" disabled={busy || post.filled} onClick={onBuy} className="h-[46px] flex-[1.3] rounded-full font-semibold disabled:opacity-50" style={{ background: INK, color: PAPER }}>
              {post.filled ? "You got one" : post.section === "pets" ? `Give them a home · ${money(post.price)}` : post.price ? `Buy it · ${money(post.price)}` : "Take it"}
            </button>
          ) : post.section === "wanted" ? (
            <button type="button" disabled={busy || post.filled || have < post.qty} onClick={onFill} className="h-[46px] flex-[1.3] rounded-full px-2 text-[13px] font-semibold disabled:opacity-50" style={{ background: INK, color: PAPER }}>
              {post.filled ? "You filled this" : have < post.qty ? `You have ${have} of ${post.qty}` : `Sell yours · ${money(Math.round(post.price * 0.95))}`}
            </button>
          ) : null}
        </div>
        {post.joke && !post.mine ? (
          <p className="mt-2 text-[12px] italic" style={{ color: MUTED }}>
            Not that kind of post. But they'll know you read it.
          </p>
        ) : sale && !post.mine && !post.market ? (
          <p className="mt-2 text-[12px]" style={{ color: MUTED }}>
            Pickup's at a post office near you, or it's mailed to your station after a day.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The full Squatchslist: posting, your posts, offers, the post office. */
function FullList({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  return (
    <div role="dialog" aria-label="All of Squatchslist" className="fixed inset-0 z-[70] flex flex-col" style={{ background: "#f6f1e3" }}>
      <div className="safe-top flex shrink-0 items-center justify-between px-3 py-2">
        <span className="text-[13px]" style={{ color: MUTED }}>
          The whole board
        </span>
        <button type="button" onClick={onClose} className="h-9 rounded-full border-2 px-4 text-[13px] font-semibold" style={{ borderColor: INK }}>
          Back to the corkboard
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <Suspense fallback={null}>
          <Squatchslist />
        </Suspense>
      </div>
    </div>
  );
}
