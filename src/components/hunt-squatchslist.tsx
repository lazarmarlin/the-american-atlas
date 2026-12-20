/**
 * Basecamp › Town › Squatchslist: the listings (squatch.ts). It looks like it's 2003 on purpose:
 * its own beige page, blue links and Times, whatever the app's theme.
 */
import { useCallback, useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { huntTile } from "@/lib/cryptids";
import { huntFix } from "@/lib/hunt-fix";
import type { HuntBag } from "@/lib/hunt";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { saveHuntPhoto } from "@/lib/hunt-photos";
import { PetPortrait } from "@/components/hunt-station";
import { ROLL } from "@/lib/photo-market";
import type { Species } from "@/lib/station";
import { BODY_MAX, BUY_SECTIONS, MAX_PRICE, MAX_QTY, SECTIONS, TITLE_MAX, TRADE_ITEMS, itemEmoji, madeOrFound, itemName, money, sectionById, spareKind, textProblem, type Section } from "@/lib/squatch";
import type { SqBoard, SqPost } from "@/lib/squatch-desk";
import { petLook, recipeGlyph, sellerGlyph, sqPetById } from "@/lib/squatch-shops";
import { hasGlyph, useLiveGlyphs } from "@/lib/live-glyphs";
import { petGlyph } from "@/lib/station";

const PAGE = "#f6f1e3";
const LINK = "#0000cc";
/** A listing you've opened, like a 2003 browser: purple for a few days (this device). */
const VISITED = "#551a8b";
const VISITED_KEY = "atlas.sq-visited";
const VISITED_FOR = 3 * 86_400_000;
function readVisited(): Record<string, number> {
  try {
    const all = JSON.parse(localStorage.getItem(VISITED_KEY) ?? "{}") as Record<string, number>;
    const now = Date.now();
    return Object.fromEntries(Object.entries(all).filter(([, at]) => now - at < VISITED_FOR));
  } catch {
    return {};
  }
}
function markVisited(id: string) {
  try {
    localStorage.setItem(VISITED_KEY, JSON.stringify({ ...readVisited(), [id]: Date.now() }));
  } catch {
    // Storage blocked: blue it stays.
  }
}
/** A listed thing's drawing (the shops' furniture, this week's Grok pictures, pets, gear), if it has one. */
function itemGlyph(item: string | null): string | null {
  if (!item) return null;
  const [kind, id = ""] = item.split(":");
  let name: string | null = null;
  if (kind === "decor") name = `decor-${id}`;
  else if (kind === "pet") {
    const p = sqPetById.get(id);
    name = p ? petGlyph(p.species, p.breed) : null;
  } else if (kind === "gear" || kind === "ing") name = id;
  else if (kind === "recipe") name = recipeGlyph(id);
  else if (kind === "bait") name = "bait";
  else if (kind === "spare") name = spareKind(item);
  return name && hasGlyph(name) ? name : null;
}

/** A shop pet's portrait, in its own coat and accessory (squatch-shops.ts petLook), or null. */
function shopPet(item: string | null) {
  if (!item?.startsWith("pet:")) return null;
  const p = sqPetById.get(item.slice(4));
  return p ? { species: p.species, breed: p.breed, variant: p.variant, ...petLook(p) } : null;
}

/** A word post's own picture: a glyph, or a track print. */
function PostPic({ pic, size }: { pic: string; size: number }) {
  if (pic.startsWith("print-")) return <img src={`/hunt-prints/${pic}.webp`} alt="" width={size} height={size} className="object-contain" draggable={false} />;
  return hasGlyph(pic) ? <Glyph name={pic} size={size} paper /> : null;
}
const hasPic = (pic: string | null | undefined): pic is string => Boolean(pic && (pic.startsWith("print-") || hasGlyph(pic)));

/** The picture beside a listing: the photo, the pet, the thing for sale, or the post's own picture. */
function ListPic({ p }: { p: SqPost }) {
  const box = "float-right ml-2 grid size-10 place-items-center overflow-hidden rounded-sm border bg-white";
  if (p.market?.thumb) return <img src={p.market.thumb} alt="" className="float-right ml-2 size-10 rounded-sm border object-cover" style={{ borderColor: RULE }} />;
  const pet = shopPet(p.item);
  if (pet)
    return (
      <span className={box} style={{ borderColor: RULE }}>
        <PetPortrait pet={pet} size={34} />
      </span>
    );
  const g = itemGlyph(p.item) ?? (p.market?.what === "film" && hasGlyph("film-roll") ? "film-roll" : null);
  if (g)
    return (
      <span className={box} style={{ borderColor: RULE }}>
        <Glyph name={g} size={36} paper />
      </span>
    );
  if (hasPic(p.pic))
    return (
      <span className={box} style={{ borderColor: RULE }}>
        <PostPic pic={p.pic} size={34} />
      </span>
    );
  return null;
}
const INK = "#222";
const RULE = "#cfc6ae";
const serif = { fontFamily: '"Times New Roman", Times, Georgia, serif' };

const desk = () => import("@/lib/squatch-desk");
const stamp = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });

type Screen = { at: "home" } | { at: "section"; section: Section } | { at: "post"; post: SqPost } | { at: "new"; section: Section } | { at: "mine" };

function bagCount(bag: HuntBag | null, item: string) {
  if (!bag) return 0;
  if (item.startsWith("gear:")) return (bag.gear as Record<string, number>)[item.slice(5)] ?? 0;
  if (item.startsWith("ing:")) return (bag.ingredients as Record<string, number>)[item.slice(4)] ?? 0;
  if (item.startsWith("bait:")) return bag.bait[item.slice(5)] ?? 0;
  if (item.startsWith("spec:")) return bag.specials[item.slice(5)] ?? 0;
  return 0;
}

export function Squatchslist() {
  const [screen, setScreen] = useState<Screen>({ at: "home" });
  const [board, setBoard] = useState<SqBoard | null>(null);
  const [bag, setBag] = useState<HuntBag | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const section = screen.at === "section" ? screen.section : null;
  const load = useCallback((s: Section | null) => {
    void desk()
      .then(({ sqBoard }) => sqBoard({ data: { section: s } }))
      .then(setBoard)
      .catch(() => setNote("Squatchslist is down. Probably a squirrel in the server."));
    void import("@/lib/hunt").then(({ huntBag }) => huntBag().then(setBag)).catch(() => {});
  }, []);
  useEffect(() => load(section), [load, section]);
  const act = async (fn: () => Promise<SqBoard>, then?: Screen) => {
    setBusy(true);
    setNote(null);
    try {
      const b = await fn();
      setBoard(b);
      // A market photo you bought: its picture onto this phone (your collection).
      if (b.bought) await saveHuntPhoto(b.bought.specimenId, { url: b.bought.image, clear: b.bought.clear, odds: 0, at: Date.now(), bought: { from: b.bought.from, price: b.bought.price, at: Date.now(), kind: b.bought.kind } });
      if (b.boughtPet) void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
      if (b.note) setNote(b.note);
      if (then) setScreen(then);
      void loadWallet();
      void import("@/lib/hunt").then(({ huntBag }) => huntBag().then(setBag)).catch(() => {});
      return true;
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const pickUp = () => {
    const fix = huntFix(5 * 60_000);
    const where = fix ? { lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy ?? 0, tile: huntTile(fix.lat, fix.lon) } : {};
    void act(async () => (await desk()).sqPickUp({ data: where }));
  };
  const link = "underline underline-offset-2";
  return (
    <div className="overflow-hidden rounded-md border text-[15px] leading-snug" style={{ background: PAGE, color: INK, borderColor: RULE, ...serif }} aria-label="Squatchslist">
      <header className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: RULE }}>
        <button type="button" onClick={() => setScreen({ at: "home" })} className="flex items-center gap-2" aria-label="Squatchslist home">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-sm bg-white">
            <Glyph name="sq-mascot" emoji="🦶" size={44} paper />
          </span>
          <span className="text-left">
            <span className="block text-2xl font-bold tracking-tight" style={{ color: "#7a1fa2" }}>
              squatchslist
            </span>
            <span className="block text-xs italic">local listings. mostly legitimate.</span>
          </span>
        </button>
        <span className="ml-auto text-right text-xs">
          hollow creek
          <br />
          &amp; beyond
        </span>
      </header>
      {board && board.pickups.length ? (
        <div className="flex items-center gap-2 border-b bg-[#fff8c4] px-3 py-2 text-sm" style={{ borderColor: RULE }} role="status">
          <span className="min-w-0 flex-1">
            📦 {board.pickups.length === 1 ? "1 thing is" : `${board.pickups.length} things are`} waiting for you at the post office.
            <span className="block text-xs">Pick up at any post office near you, or it's mailed to you after a day.</span>
          </span>
          <button type="button" disabled={busy} onClick={pickUp} className={"shrink-0 " + link} style={{ color: LINK }}>
            pick up
          </button>
        </div>
      ) : null}
      {note ? (
        <p className="border-b bg-white px-3 py-2 text-sm" style={{ borderColor: RULE }} role="alert">
          {note}
        </p>
      ) : null}
      <div className="px-3 py-3">
        {screen.at === "home" ? (
          <Home counts={board ? countBySection(board.posts) : null} onSection={(s) => setScreen({ at: "section", section: s })} onNew={(s) => setScreen({ at: "new", section: s })} onMine={() => setScreen({ at: "mine" })} />
        ) : screen.at === "section" ? (
          <ListView
            title={sectionById.get(screen.section)!.name}
            posts={(board?.posts ?? []).filter((p) => p.section === screen.section)}
            loading={!board}
            onOpen={(p) => {
              markVisited(p.id);
              setScreen({ at: "post", post: p });
            }}
            onNew={sectionById.get(screen.section)!.shops || sectionById.get(screen.section)!.listFrom ? undefined : () => setScreen({ at: "new", section: screen.section })}
            hint={sectionById.get(screen.section)!.listFrom}
            onBack={() => setScreen({ at: "home" })}
          />
        ) : screen.at === "mine" ? (
          <ListView title="my posts" posts={board?.mine ?? []} loading={!board} onOpen={(p) => setScreen({ at: "post", post: p })} onBack={() => setScreen({ at: "home" })} showStatus />
        ) : screen.at === "post" ? (
          <PostView
            post={screen.post}
            busy={busy}
            have={screen.post.item ? bagCount(bag, screen.post.item) : 0}
            onBack={() => setScreen(screen.post.mine ? { at: "mine" } : { at: "section", section: screen.post.section })}
            onBuy={() => void act(async () => (await desk()).sqBuy({ data: { id: screen.post.id } }), { at: "section", section: screen.post.section })}
            onFill={() => void act(async () => (await desk()).sqFill({ data: { id: screen.post.id } }), { at: "section", section: "wanted" })}
            onDown={() => void act(async () => (await desk()).sqTakeDown({ data: { id: screen.post.id } }), { at: "mine" })}
            onReport={() => void act(async () => (await desk()).sqReport({ data: { id: screen.post.id } }), { at: "section", section: screen.post.section })}
            onOffer={(id, take) => void act(async () => (await desk()).sqOffer({ data: { id, take } }), { at: "mine" })}
            onReprice={(price) => void act(async () => (await desk()).sqReprice({ data: { id: screen.post.id, price } }), { at: "mine" })}
          />
        ) : (
          <NewPost
            section={screen.section}
            bag={bag}
            busy={busy}
            onBack={() => setScreen({ at: "section", section: screen.section })}
            onPost={(d) =>
              act(async () => {
                if (d.item !== "film") return (await desk()).sqPost({ data: d });
                // Film is the market's (it goes up straight away, no post office).
                const { listFilm } = await import("@/lib/bounty");
                useWallet.getState().set(await listFilm({ data: { rolls: d.qty, price: d.price } }));
                return { ...(await (await desk()).sqBoard({ data: { section: "sale" } })), note: "Film listed." };
              }, { at: "section", section: d.section })
            }
          />
        )}
      </div>
      <footer className="border-t px-3 py-2 text-center text-[12px] italic" style={{ borderColor: RULE }}>
        Squatchslist is not responsible for items that are, or become, haunted. Pickup is at the post office. Nobody meets anybody.
      </footer>
    </div>
  );
}

/** A price beside a post: for anything that's for sale or wanted (not a townsperson's look-only post). */
const showsPrice = (p: SqPost) => Boolean(sectionById.get(p.section)?.item) && !(p.joke && p.npc && p.price === 0 && p.section !== "free");

function countBySection(posts: SqPost[]) {
  const out: Partial<Record<Section, number>> = {};
  for (const p of posts) out[p.section] = (out[p.section] ?? 0) + 1;
  return out;
}

function Home({ counts, onSection, onNew, onMine }: { counts: Partial<Record<Section, number>> | null; onSection: (s: Section) => void; onNew: (s: Section) => void; onMine: () => void }) {
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={() => onNew("sale")} className="underline underline-offset-2" style={{ color: LINK }}>
          create a posting
        </button>
        <button type="button" onClick={onMine} className="underline underline-offset-2" style={{ color: LINK }}>
          my posts
        </button>
      </div>
      <ul className="grid gap-2">
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onSection(s.id)} className="text-left">
              <span className="text-lg font-bold underline underline-offset-2" style={{ color: LINK }}>
                {s.name}
              </span>
              {counts ? <span className="ml-1.5 text-sm tabular-nums text-[#666]">({counts[s.id] ?? 0})</span> : null}
              <span className="block text-xs">{s.blurb}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ListView({ title, posts, loading, onOpen, onNew, onBack, showStatus, hint }: { title: string; posts: SqPost[]; loading: boolean; onOpen: (p: SqPost) => void; onNew?: () => void; onBack: () => void; showStatus?: boolean; hint?: string }) {
  const [visited] = useState(readVisited);
  // Pictures put up since this build (this week's) arrive a moment after: draw again when they do.
  useLiveGlyphs((st) => st.live);
  return (
    <div>
      <div className="flex items-center gap-3 text-sm">
        <button type="button" onClick={onBack} className="underline underline-offset-2" style={{ color: LINK }}>
          « squatchslist
        </button>
        <span className="font-bold">› {title}</span>
        {onNew ? (
          <button type="button" onClick={onNew} className="ml-auto underline underline-offset-2" style={{ color: LINK }}>
            post
          </button>
        ) : null}
      </div>
      {hint ? <p className="mt-1 text-xs italic">{hint}</p> : null}
      {loading ? <p className="mt-3 text-sm italic">loading…</p> : !posts.length ? <p className="mt-3 text-sm italic">nothing here yet. be the first.</p> : null}
      <ul className="mt-2 divide-y" style={{ borderColor: RULE }} aria-label={`${title} listings`}>
        {posts.map((p) => (
          <li key={p.id} className="py-1.5" style={{ borderColor: RULE }}>
            <button type="button" onClick={() => onOpen(p)} className="block w-full text-left" aria-label={p.title}>
              <ListPic p={p} />
              <span className="mr-2 text-xs tabular-nums">{stamp(p.at)}</span>
              <span className="underline underline-offset-2" style={{ color: visited[p.id] ? VISITED : LINK }} data-visited={visited[p.id] ? "" : undefined}>
                {p.title}
              </span>
              {showsPrice(p) ? <span className="ml-1 text-sm"> – {money(p.price)}</span> : <span className="ml-1 text-sm italic">{p.section === "photos" && p.npc ? " – just looking" : ""}</span>}
              <span className="ml-1 text-xs text-[#666]">
                ({p.mine ? "you" : p.name}){showStatus && p.status !== "open" ? ` · ${p.status}` : ""}
                {p.mine && p.market?.offers.length ? ` · ${p.market.offers.length} ${p.market.offers.length === 1 ? "offer" : "offers"}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PostView({ post, busy, have, onBack, onBuy, onFill, onDown, onReport, onOffer, onReprice }: { post: SqPost; busy: boolean; have: number; onBack: () => void; onBuy: () => void; onFill: () => void; onDown: () => void; onReport: () => void; onOffer: (id: string, take: boolean) => void; onReprice: (dollars: number) => void }) {
  // Your own listing, still up, with a price: change it right here (no taking it down to do it).
  const canReprice = post.mine && post.status === "open" && (Boolean(post.market) || ((post.section === "sale" || post.section === "pets") && post.price > 0));
  const [price, setPrice] = useState(() => String(Math.round(post.price / 100)));
  const btn = "h-10 rounded border px-3 text-sm font-bold disabled:opacity-50";
  const sale = BUY_SECTIONS.includes(post.section);
  useLiveGlyphs((st) => st.live);
  return (
    <article aria-label={`Post: ${post.title}`}>
      <button type="button" onClick={onBack} className="text-sm underline underline-offset-2" style={{ color: LINK }}>
        « back
      </button>
      <h3 className="mt-2 text-xl font-bold">
        {post.title}
        {showsPrice(post) ? <span className="font-normal"> – {money(post.price)}</span> : null}
      </h3>
      <p className="flex items-center gap-1.5 text-xs text-[#666]">
        {post.npc ? (
          <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-white">
            <Glyph name={post.avatar && hasGlyph(post.avatar) ? post.avatar : sellerGlyph(post.who)} emoji={post.emoji} size={28} paper />
          </span>
        ) : null}
        <span>
          posted {stamp(post.at)} by {post.mine ? "you" : post.name} · {sectionById.get(post.section)!.name}
        </span>
      </p>
      {shopPet(post.item) ? (
        <span className="mt-2 grid size-36 place-items-center rounded-sm border bg-white" style={{ borderColor: RULE }} aria-label={`A picture of ${itemName(post.item!)}`}>
          <PetPortrait pet={shopPet(post.item)!} size={120} />
        </span>
      ) : itemGlyph(post.item) ? (
        <span className="mt-2 grid size-36 place-items-center rounded-sm border bg-white" style={{ borderColor: RULE }} aria-label={`A picture of the ${itemName(post.item!)}`}>
          <Glyph name={itemGlyph(post.item)} size={128} paper />
        </span>
      ) : hasPic(post.pic) ? (
        <span className="mt-2 grid size-36 place-items-center rounded-sm border bg-white" style={{ borderColor: RULE }} aria-label="The picture with the post">
          <PostPic pic={post.pic} size={128} />
        </span>
      ) : null}
      {post.item ? (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded border bg-white px-2 py-1 text-sm" style={{ borderColor: RULE }}>
          {itemGlyph(post.item) ? <Glyph name={itemGlyph(post.item)} size={20} paper /> : <span aria-hidden>{itemEmoji(post.item)}</span>}
          {post.qty > 1 ? `${post.qty} × ` : ""}
          {itemName(post.item)}
        </p>
      ) : null}
      {post.market?.thumb ? <img src={post.market.thumb} alt="The photo (a preview)" className="mt-2 w-40 rounded-sm border" style={{ borderColor: RULE }} /> : null}
      {post.market?.pet ? (
        <span className="mt-2 inline-block rounded-sm border bg-white p-1" style={{ borderColor: RULE }}>
          <PetPortrait pet={{ species: post.market.pet.species as Species, breed: post.market.pet.breed, coat: "natural", accessory: "none", variant: post.market.pet.variant }} size={72} />
        </span>
      ) : null}
      <p className="mt-2 whitespace-pre-wrap">{post.body}</p>
      {post.detail ? <p className="mt-2 rounded border bg-white px-2 py-1.5 text-sm" style={{ borderColor: RULE }}>{post.detail}</p> : null}
      {post.mine && post.market?.offers.length ? (
        <div className="mt-3 rounded border bg-white px-2 py-1.5" style={{ borderColor: RULE }} aria-label="Offers">
          <p className="text-sm font-bold">offers</p>
          <ul className="mt-1 grid gap-1.5">
            {post.market.offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span>
                  {o.emoji} {o.name} offers <b>{money(o.price * 100)}</b>
                  <span className="text-xs text-[#666]"> (till {new Date(o.expires).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })})</span>
                </span>
                <span className="ml-auto flex gap-2">
                  <button type="button" disabled={busy} onClick={() => onOffer(o.id, true)} className="underline underline-offset-2" style={{ color: "#7a1fa2" }}>
                    take it
                  </button>
                  <button type="button" disabled={busy} onClick={() => onOffer(o.id, false)} className="underline underline-offset-2" style={{ color: LINK }}>
                    no thanks
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {post.mine && post.market?.soldTo ? <p className="mt-2 text-sm italic">sold to {post.market.soldTo}</p> : null}
      {canReprice ? (
        <form
          className="mt-4 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number(price) >= 1 && Number(price) * 100 !== post.price) onReprice(Number(price));
          }}
        >
          <label className="flex h-10 items-center gap-1 rounded border px-2 text-sm" style={{ borderColor: RULE }}>
            $
            <input inputMode="numeric" aria-label="New price" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 7))} className="w-20 bg-transparent outline-none" />
          </label>
          <button type="submit" disabled={busy || !(Number(price) >= 1) || Number(price) * 100 === post.price} className="h-10 rounded border px-3 text-sm font-bold disabled:opacity-50" style={{ borderColor: RULE }}>
            change price
          </button>
        </form>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {post.mine ? (
          post.status === "open" ? (
            <button type="button" disabled={busy} onClick={onDown} className={btn} style={{ borderColor: RULE }}>
              take it down
            </button>
          ) : (
            <span className="text-sm italic">{post.status}</span>
          )
        ) : post.joke ? (
          <p className="text-sm italic">{post.who === "SQ_admin" ? "SQ_admin hasn't answered your reply. He never does." : "reply? it's not that kind of post. but they'll know you read it."}</p>
        ) : sale ? (
          <button type="button" disabled={busy || post.filled} onClick={onBuy} className={btn} style={{ borderColor: "#7a1fa2", color: "#7a1fa2" }}>
            {post.filled ? "you got one" : post.section === "pets" ? `give them a home (${money(post.price)})` : post.price ? `buy it (${money(post.price)})` : "take it"}
          </button>
        ) : post.section === "wanted" ? (
          <button type="button" disabled={busy || post.filled || have < post.qty} onClick={onFill} className={btn} style={{ borderColor: "#7a1fa2", color: "#7a1fa2" }}>
            {post.filled ? "you filled this" : have < post.qty ? `you have ${have} of ${post.qty}` : `sell them yours (${money(Math.round(post.price * 0.95))} after 5%)`}
          </button>
        ) : null}
        {!post.mine && !post.npc && !post.market ? (
          <button type="button" disabled={busy} onClick={onReport} className="ml-auto text-xs underline underline-offset-2" style={{ color: "#a00" }}>
            report
          </button>
        ) : null}
      </div>
      {sale && !post.mine && !post.joke ? <p className="mt-2 text-xs italic">{post.market ? (post.market.what === "photo" ? "It goes straight to your collection (Money). The seller keeps their catch; you get the picture." : "Yours straight away, no post office.") : "Pickup's at a post office near you (or it's mailed after a day)."}</p> : null}
    </article>
  );
}

function NewPost({ section: start, bag, busy, onBack, onPost }: { section: Section; bag: HuntBag | null; busy: boolean; onBack: () => void; onPost: (d: { section: Section; title: string; body: string; item: string | null; qty: number; price: number }) => Promise<boolean> }) {
  const [section, setSection] = useState<Section>(start);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [item, setItem] = useState<string>("");
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState("5");
  const withItem = sectionById.get(section)!.item;
  // Selling: what you've got. Wanted: anything.
  const film = useWallet((w) => w.wallet?.film ?? 0);
  // What you made or found (cooked bait, local specialties) sells too.
  const made = section === "wanted" ? [] : [...Object.keys(bag?.bait ?? {}).map((f) => `bait:${f}`), ...Object.keys(bag?.specials ?? {}).map((f) => `spec:${f}`)].filter((i) => madeOrFound(i) && bagCount(bag, i) > 0);
  const items = [...TRADE_ITEMS.filter((i) => section === "wanted" || bagCount(bag, i) > 0), ...made, ...(section === "sale" && film >= ROLL ? ["film"] : [])];
  const problem = textProblem(`${title}\n${body}`);
  const field = "w-full rounded border bg-white px-2 py-1.5 text-[15px]";
  const ready = title.trim().length >= 3 && !problem && (!withItem || (item && (section === "free" || Number(price) >= 1)));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || busy) return;
        void onPost({ section, title, body, item: withItem ? item : null, qty: withItem ? qty : 1, price: section === "free" || !withItem ? 0 : Number(price) });
      }}
      className="grid gap-2"
      aria-label="New posting"
    >
      <button type="button" onClick={onBack} className="justify-self-start text-sm underline underline-offset-2" style={{ color: LINK }}>
        « back
      </button>
      <h3 className="text-lg font-bold">create a posting</h3>
      <label className="grid gap-0.5 text-sm">
        section
        <select value={section} onChange={(e) => setSection(e.target.value as Section)} className={field} style={{ borderColor: RULE }}>
          {SECTIONS.filter((s) => !s.shops && !s.listFrom).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-0.5 text-sm">
        title
        <input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} className={field} style={{ borderColor: RULE }} placeholder={section === "missed" ? "You: tall. Me: also there." : "Night vision, barely haunted"} />
      </label>
      <label className="grid gap-0.5 text-sm">
        description
        <textarea value={body} maxLength={BODY_MAX} rows={4} onChange={(e) => setBody(e.target.value)} className={field} style={{ borderColor: RULE }} />
      </label>
      {withItem ? (
        <>
          <label className="grid gap-0.5 text-sm">
            {section === "wanted" ? "what you want" : "what you're listing (from your bag)"}
            <select value={item} onChange={(e) => setItem(e.target.value)} className={field} style={{ borderColor: RULE }}>
              <option value="">pick one…</option>
              {items.map((i) => (
                <option key={i} value={i}>
                  {i === "film" ? `rolls of film (you have ${Math.floor(film / ROLL)})` : itemName(i)}
                  {section !== "wanted" && i !== "film" ? ` (you have ${bagCount(bag, i)})` : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-0.5 text-sm">
              how many
              <input type="number" min={1} max={MAX_QTY} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(MAX_QTY, Math.floor(Number(e.target.value) || 1))))} className={field} style={{ borderColor: RULE }} />
            </label>
            {section !== "free" ? (
              <label className="grid gap-0.5 text-sm">
                {section === "wanted" ? "you'll pay ($)" : "price ($)"}
                <input type="number" min={1} max={MAX_PRICE} value={price} onChange={(e) => setPrice(e.target.value)} className={field} style={{ borderColor: RULE }} />
              </label>
            ) : null}
          </div>
          <p className="text-xs italic">
            {section === "wanted" ? "The money's held until someone fills it (you get it back if nobody does)." : "It leaves your bag now; it comes back if you take the post down or it expires in a week."} Squatchslist keeps 5% of a sale.
          </p>
        </>
      ) : null}
      {problem ? (
        <p className="text-sm text-[#a00]" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" disabled={!ready || busy} className="h-11 rounded border text-sm font-bold disabled:opacity-50" style={{ borderColor: "#7a1fa2", color: "#7a1fa2", background: "#fff" }}>
        {busy ? "posting…" : "publish"}
      </button>
      <p className="text-[12px] italic">No links, phone numbers, addresses or meetups. Posts are checked before they go up, can be reported, and come down after a week.</p>
    </form>
  );
}
