import { hasGlyph, useLiveGlyphs } from "@/lib/live-glyphs";
import { useLiveContent } from "@/lib/content-sync";
/**
 * Critter (Basecamp → Money → Critter): the hunt's social feed. Sightings from across the country,
 * the analysts' desk, and Chip Hollister's calls on "Bucks Wild!" (critter.ts: always wrong).
 */
import { useEffect, useState, type ReactNode } from "react";
import { BadgeCheck, BookOpen, Binoculars, Compass, Heart, Info, MapPin, MessageCircle, Repeat2, Scale, Send, Star, TrendingUp, Tv } from "lucide-react";
import { SendToSheet } from "@/components/chat-send";
import { Glyph } from "@/components/glyph";
import { CritterThread } from "@/components/hunt-critter-thread";
import { accountByHandle, ago, chipResult, DEBATE_MIN, feed, hoaxDebate, localClues, storyPosts, type Post } from "@/lib/critter";
import { useDen } from "@/lib/hunt-den";
import { WINDOW_MS } from "@/lib/cryptids";
import { localNow } from "@/lib/hunt-local";
import { tickerBySym } from "@/lib/exchange";
import { TickerSheet, useHoldings, useNow } from "@/components/hunt-exchange";
import type { HuntBag } from "@/lib/hunt";

import { CRITTER } from "@/lib/critter-look";
/** What a post is about, by colour and icon. */
const KIND_LOOK = {
  sighting: { color: "#c98a2e", icon: Binoculars, name: "Sighting" },
  market: { color: "#3f8f5a", icon: TrendingUp, name: "Markets" },
  chip: { color: "#c4493a", icon: Tv, name: "Bucks Wild!" },
  town: { color: "#9a7a34", icon: BookOpen, name: "Hollow Creek" },
  near: { color: "#2f7fa8", icon: MapPin, name: "Near you" },
  review: { color: "#b8861e", icon: Star, name: "Your review" },
} as const;
const lookOf = (p: Post) => KIND_LOOK[p.story ? "town" : p.near != null ? "near" : p.review ? "review" : p.kind];

/** A small tag on a post: an icon and a few words, in a soft wash of its colour. */
function Tag({ color, icon: Icon, children }: { color: string; icon: typeof MapPin; children: ReactNode }) {
  return (
    <p className="mt-1 mr-1 inline-flex max-w-full items-center gap-1 rounded-[4px] border px-1.5 py-[1px] text-[12px] leading-[18px] font-medium" style={{ borderColor: `${color}55`, background: `${color}12`, color }}>
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

const FILTERS = [
  ["all", "For you"],
  ["near", "Near you"],
  ["town", "Hollow Creek"],
  ["sighting", "Sightings"],
  ["market", "Markets"],
  ["chip", "Bucks Wild!"],
] as const;

const count = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));

/** Post text with $TICKERS you can tap. */
function Text({ text, onSym }: { text: string; onSym: (sym: string) => void }): ReactNode {
  const parts = text.split(/(\$[A-Z]{3,4}\b)/g);
  return parts.map((part, i) => {
    const sym = part.startsWith("$") ? part.slice(1) : null;
    return sym && tickerBySym.has(sym) ? (
      <button key={i} type="button" onClick={() => onSym(sym)} className="font-semibold" style={{ color: "#2f7f4a" }}>
        {part}
      </button>
    ) : (
      <span key={i}>{part}</span>
    );
  });
}

function Badge({ kind }: { kind?: Post["who"]["badge"] }) {
  if (!kind) return null;
  if (kind === "tv") return <Tv className="size-3.5 shrink-0 text-accent" aria-label="On TV" />;
  return <BadgeCheck className={"size-3.5 shrink-0 " + (kind === "bureau" ? "text-[#c9a54a]" : "text-[#4c8fd6]")} aria-label={kind === "bureau" ? "Bureau" : "Certified analyst"} />;
}

function PostRow({ p, now, onSym, onOpen, onShare }: { p: Post; now: number; onSym: (sym: string) => void; onOpen?: (p: Post) => void; onShare?: (p: Post) => void }) {
  const result = chipResult(p, now);
  // A live ad's picture can arrive after the app opens.
  useLiveGlyphs((s) => s.live);
  const look = lookOf(p);
  const KindIcon = look.icon;
  // Yours to like and rehowl (on this phone; the counts are everyone else's).
  const [liked, setLiked] = useState(false);
  const [howled, setHowled] = useState(false);
  return (
    <li className="min-w-0 border-b" style={{ borderColor: "rgba(42,38,32,.13)" }}>
      <article className="flex min-w-0 gap-2.5 py-2.5" aria-label={`${p.who.name}: ${p.text}`}>
        {/* The avatar, ringed in the colour of what they post about, with its little badge. */}
        <span className="relative mt-0.5 size-10 shrink-0">
          <span className="grid size-10 place-items-center overflow-hidden rounded-full text-lg" style={{ background: "#ebe4d2", boxShadow: `0 0 0 1.5px #f6f0e0, 0 0 0 3px ${look.color}` }}>
            {p.who.glyph ? <Glyph name={p.who.glyph} emoji={p.who.emoji} size={40} className="rounded-full" paper={p.who.glyph.startsWith("cast-")} /> : p.who.emoji}
          </span>
          <span className="absolute -right-1 -bottom-1 grid size-[17px] place-items-center rounded-full text-white" style={{ background: look.color, boxShadow: "0 0 0 1.5px #f6f0e0" }} title={look.name}>
            <KindIcon className="size-2.5" aria-hidden />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1 text-[14px] leading-5" style={{ color: CRITTER.muted }}>
            <span className="truncate font-semibold" style={{ color: CRITTER.ink }}>
              {p.who.name}
            </span>
            <Badge kind={p.who.badge} />
            <span className="min-w-0 truncate">@{p.who.handle}</span>
            <span className="shrink-0">· {p.ad ? "Promoted" : ago(p.at, now)}</span>
          </p>
          <p className="break-words text-[15px] leading-[1.38]" style={{ color: CRITTER.ink }}>
            <Text text={p.text} onSym={onSym} />
          </p>
          {p.ad && hasGlyph(p.adImage ?? `ad-${p.ad}`) ? <Glyph name={p.adImage ?? `ad-${p.ad}`} size={220} className="mt-1.5 w-full max-w-[210px] rounded-lg" alt={`${p.who.name} ad`} /> : null}
          {p.debate ? <Tag color={p.debate === "real" ? "#3f8f5a" : "#c4493a"} icon={Scale}>{p.debate === "real" ? "Team real" : "Team fake"} · the photo you sold</Tag> : null}
          {p.story ? <Tag color={KIND_LOOK.town.color} icon={BookOpen}>{p.story} · the story so far, at the Courier</Tag> : null}
          {p.near != null ? (
            <Tag color={KIND_LOOK.near.color} icon={MapPin}>{p.near < 0.1 ? "Right by you" : `${p.near} mi from you`} · unconfirmed</Tag>
          ) : p.roam ? (
            <Tag color="#9a7a34" icon={Compass}>The Wanderer</Tag>
          ) : null}
          {result ? (
            <Tag color={result === "wrong" ? "#c4493a" : "#3f8f5a"} icon={Info}>
              {result === "wrong" ? `Readers added context: $${p.sym} went ${p.call === "up" ? "down" : "up"}.` : "Readers added context: he was right. Huh."}
            </Tag>
          ) : null}
          <div className="-mb-1 -ml-2 flex max-w-[17.5rem] items-center justify-between text-[12.5px]" style={{ color: CRITTER.muted }} aria-label={`${p.replies} replies, ${p.reposts} rehowls, ${p.likes} likes`}>
            <button type="button" onClick={() => onOpen?.(p)} disabled={!onOpen} aria-label="Comments" className="flex h-8 items-center gap-1 rounded-full px-2 disabled:opacity-100">
              <MessageCircle className="size-4" aria-hidden /> {count(p.replies)}
            </button>
            <button type="button" onClick={() => setHowled((v) => !v)} aria-pressed={howled} aria-label="Rehowl" className="flex h-8 items-center gap-1 rounded-full px-2" style={howled ? { color: "#3f8f5a" } : undefined}>
              <Repeat2 className="size-4" aria-hidden /> {count(p.reposts + (howled ? 1 : 0))}
            </button>
            <button type="button" onClick={() => setLiked((v) => !v)} aria-pressed={liked} aria-label="Like" className="flex h-8 items-center gap-1 rounded-full px-2" style={liked ? { color: "#c4493a" } : undefined}>
              <Heart className="size-4" fill={liked ? "currentColor" : "none"} aria-hidden /> {count(p.likes + (liked ? 1 : 0))}
            </button>
            {onShare ? (
              <button type="button" onClick={() => onShare(p)} aria-label="Send to a chat" className="grid size-8 place-items-center rounded-full">
                <Send className="size-4" aria-hidden />
              </button>
            ) : (
              <span className="size-8" />
            )}
          </div>
        </div>
      </article>
    </li>
  );
}

export function Critter({ bag, onBag }: { bag: HuntBag | null; onBag?: (bag: HuntBag) => void }) {
  const now = useNow(20_000);
  // Live posts, accounts and ads (content.ts) redraw the feed when they arrive.
  useLiveContent((s) => s.v);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [sym, setSym] = useState<string | null>(null);
  const holdings = useHoldings(bag, now);
  // Your hoaxes, argued over (and your parrot's two cents).
  const [buzz, setBuzz] = useState<import("@/lib/bounty").HoaxOut[]>([]);
  const tick = Math.floor(now / 120_000);
  useEffect(() => {
    let live = true;
    void import("@/lib/bounty")
      .then(({ myHoaxBuzz }) => myHoaxBuzz())
      // Argued over for DEBATE_MIN, and a little after if it's caught.
      .then((r) => live && setBuzz(r.filter((b) => now - b.at < (DEBATE_MIN + 60) * 60_000 || (b.caught != null && now - b.caught < 60 * 60_000))))
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  const parrot = useDen((s) => s.den?.pets.find((p) => p.species === "parrot" && !p.listed)?.name ?? null);
  const debate = hoaxDebate(buzz, now, parrot);
  const near = localClues(localNow(Math.floor(now / WINDOW_MS)), now);
  // The day's posts the AI wrote (critter-ai.ts), if it's set up: in the same feed.
  const [aiPosts, setAiPosts] = useState<Post[]>([]);
  const aiTick = Math.floor(now / 600_000);
  useEffect(() => {
    let live = true;
    void import("@/lib/critter-ai")
      .then(({ dailyPosts }) => dailyPosts())
      .then((rows) => {
        if (!live) return;
        const out: Post[] = [];
        for (const r of rows) {
          const who = accountByHandle(r.handle);
          if (who) out.push({ id: r.id, at: r.at, who, text: r.text, kind: who.badge === "analyst" || who.badge === "bureau" ? "market" : who.badge === "tv" ? "chip" : "sighting", replies: 3 + (r.text.length % 17), reposts: r.text.length % 23, likes: 10 + (r.text.length % 90) });
        }
        setAiPosts(out);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [aiTick]);
  // Your gear reviews (brand-life.ts), as your own posts.
  const [reviews, setReviews] = useState<Post[]>([]);
  useEffect(() => {
    let live = true;
    void Promise.all([import("@/lib/brand-life"), import("@/lib/brand-events"), import("@/lib/brands")])
      .then(async ([{ myReviews }, { brandedName }, { brandById }]) => {
        const rows = await myReviews();
        if (!live) return;
        setReviews(
          rows.map((r) => {
            const b = brandById.get(r.brand);
            return { id: r.id, at: r.at, who: { handle: "you", name: "You", emoji: "⭐", bio: "", kinds: [] }, text: `${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)} ${brandedName(r.kind, r.brand)}: ${r.text}${b?.sym ? ` $${b.sym}` : ""}`, sym: b?.sym || undefined, kind: "market" as const, review: true, replies: 0, reposts: 0, likes: 0 };
          }),
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [aiTick]);
  const [thread, setThread] = useState<Post | null>(null);
  /** A post being sent to a chat. */
  const [sharing, setSharing] = useState<Post | null>(null);
  // A reply's notification tapped: its thread opens (the post came with the notification).
  useEffect(() => {
    const take = () =>
      void import("@/lib/hunt-notify").then(({ takeCritterOpen }) => {
        const raw = takeCritterOpen();
        if (!raw) return;
        try {
          setThread(JSON.parse(raw) as Post);
        } catch {
          // An old notification: Critter's open, at least.
        }
      });
    take();
    window.addEventListener("critter-open", take);
    return () => window.removeEventListener("critter-open", take);
  }, []);
  // The funds' AI posts (fa-<day>-<part>-n) stand in for their canned day posts (critter.ts) that day.
  const aiFund = new Set(aiPosts.filter((p) => p.id.startsWith("fa-")).map((p) => p.id.split("-").slice(1, 3).join("-")));
  const canned = (p: Post) => {
    const m = /^(fd|fm|pzm|pz)(\d+)/.exec(p.id);
    if (!m || (m[1] === "pz" && !/^pz\d+$/.test(p.id))) return false;
    return aiFund.has(`${m[2]}-${m[1] === "fd" || m[1] === "pz" ? "evening" : "morning"}`);
  };
  // Hollow Creek: the whole running story so far, not just the last few hours.
  const posts = (filter === "town" ? storyPosts(now - 30 * 86_400_000, now).sort((a, b) => b.at - a.at) : filter === "near" ? near : [...near, ...debate, ...reviews, ...aiPosts.filter((p) => p.at <= now), ...feed(now).filter((p) => !canned(p))].sort((a, b) => b.at - a.at)).filter((p) => filter === "all" || filter === "near" || filter === "town" || p.kind === filter);
  const lastHour = posts.filter((p) => !p.ad && now - p.at < 3_600_000 && p.at <= now).length;
  return (
    <section className="mt-1 min-w-0" aria-label="Critter">
      {/* Along the top: the feed's tabs, underlined in moss, and how busy it is out there. */}
      <div className="sticky top-0 z-10 -mx-4 border-b px-4" style={{ background: "rgba(246,240,224,.96)", borderColor: "rgba(42,38,32,.16)" }}>
        <div className="-mx-1 flex overflow-x-auto px-1 [scrollbar-width:none]" role="tablist" aria-label="Feed">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className="relative h-10 shrink-0 px-2.5 text-[14px]" style={filter === id ? { color: CRITTER.ink, fontWeight: 700 } : { color: CRITTER.muted, fontWeight: 500 }}>
              {label}
              {filter === id ? <span aria-hidden className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-full" style={{ background: CRITTER.moss2 }} /> : null}
            </button>
          ))}
        </div>
      </div>
      <p className="flex items-center gap-1.5 border-b py-1.5 text-[12.5px]" style={{ borderColor: "rgba(42,38,32,.13)", color: CRITTER.muted }}>
        <span aria-hidden className="critter-live size-2 rounded-full" style={{ background: "#5fa66a" }} />
        {lastHour ? `${lastHour} new ${lastHour === 1 ? "post" : "posts"} in the last hour` : "What the country\u2019s seeing, and what the market\u2019s doing"}
      </p>
      {posts.length ? (
        <ul>
          {posts.map((p) => (
            <PostRow key={p.id} p={p} now={now} onSym={setSym} onOpen={setThread} onShare={setSharing} />
          ))}
        </ul>
      ) : (
        <div className="mt-3 rounded-[18px] border border-dashed px-5 py-8 text-center" style={{ borderColor: CRITTER.line, color: CRITTER.muted }}>
          <Glyph name="critter-logo" emoji="🦗" size={44} className="mx-auto rounded-full opacity-70" />
          <p className="mt-2 text-[14px] leading-snug">{filter === "chip" ? "Bucks Wild! is off the air. Chip's back when the market opens at 6 AM ET." : filter === "town" ? "Nothing going on in Hollow Creek right now. The next story starts soon." : filter === "near" ? "Nobody near you is posting yet. Open the hunt map so Critter knows where you are, and check back: new tips come in through every two-hour window." : "Quiet out there. Check back in a few minutes."}</p>
        </div>
      )}
      {thread ? <CritterThread post={thread} onClose={() => setThread(null)} /> : null}
      {sharing ? (
        <SendToSheet
          label="Send this post"
          hint={`${sharing.who.name}: ${sharing.text.length > 80 ? `${sharing.text.slice(0, 80)}…` : sharing.text}`}
          top
          onClose={() => setSharing(null)}
          onSend={async (to) => {
            const [{ critterShareBody }, { sendSealed }] = await Promise.all([import("@/lib/critter-share"), import("@/lib/chat-outbox")]);
            const id = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
            await sendSealed({ data: { thread: to, id, kind: "text", body: critterShareBody(sharing) } });
          }}
        />
      ) : null}
      {sym ? <TickerSheet sym={sym} holdings={holdings} onSold={(_, next) => next && onBag?.(next)} onClose={() => setSym(null)} /> : null}
    </section>
  );
}
