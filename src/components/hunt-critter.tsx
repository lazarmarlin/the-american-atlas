import { hasGlyph, useLiveGlyphs } from "@/lib/live-glyphs";
import { useLiveContent } from "@/lib/content-sync";
/**
 * Critter (Basecamp → Money → Critter): the hunt's social feed. Sightings from across the country,
 * the analysts' desk, and Chip Hollister's calls on "Bucks Wild!" (critter.ts: always wrong).
 */
import { useEffect, useState, type ReactNode } from "react";
import { BadgeCheck, Heart, MessageCircle, Repeat2, Send, Tv } from "lucide-react";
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
      <button key={i} type="button" onClick={() => onSym(sym)} className="font-semibold text-accent">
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
  return (
    <li className="flex min-w-0 gap-3 py-3">
      <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-elevated text-xl">
        {p.who.glyph ? <Glyph name={p.who.glyph} emoji={p.who.emoji} size={40} className="rounded-full" paper={p.who.glyph.startsWith("cast-")} /> : p.who.emoji}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1 text-[14px]">
          <span className="truncate font-semibold">{p.who.name}</span>
          <Badge kind={p.who.badge} />
          <span className="truncate text-muted">@{p.who.handle}{p.ad ? "" : ` · ${ago(p.at, now)}`}</span>
        </p>
        {p.ad ? <p className="text-[12px] font-medium text-muted">Promoted</p> : null}
        {p.ad && hasGlyph(p.adImage ?? `ad-${p.ad}`) ? <Glyph name={p.adImage ?? `ad-${p.ad}`} size={160} className="mt-1.5 rounded-lg" alt={`${p.who.name} ad`} /> : null}
        <p className="mt-0.5 break-words text-[15px] leading-snug">
          <Text text={p.text} onSym={onSym} />
        </p>
        {p.debate ? (
          <p className={"mt-1 inline-block rounded-md px-1.5 py-0.5 text-[12px] font-medium " + (p.debate === "real" ? "bg-[#4caf6e]/15 text-[#4caf6e]" : "bg-[#e2553f]/15 text-[#e2553f]")}>{p.debate === "real" ? "Team real" : "Team fake"} · the photo you sold</p>
        ) : null}
        {p.story ? <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-[#c9a54a]/15 px-1.5 py-0.5 text-[12px] font-medium text-[#a8852f]">📖 {p.story} · The story so far, at the Courier</p> : null}
        {p.near != null ? (
          <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-accent/12 px-1.5 py-0.5 text-[12px] font-medium text-accent">📍 {p.near < 0.1 ? "Right by you" : `${p.near} mi from you`} · unconfirmed</p>
        ) : p.roam ? (
          <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-[#c9a54a]/15 px-1.5 py-0.5 text-[12px] font-medium text-[#a8852f]">🧭 The Wanderer</p>
        ) : null}
        {result ? (
          <p className={"mt-1 inline-block rounded-md px-1.5 py-0.5 text-[12px] font-medium " + (result === "wrong" ? "bg-[#e2553f]/15 text-[#e2553f]" : "bg-[#4caf6e]/15 text-[#4caf6e]")}>
            {result === "wrong" ? `Readers added context: $${p.sym} went ${p.call === "up" ? "down" : "up"}.` : "Readers added context: he was right. Huh."}
          </p>
        ) : null}
        <p className="mt-1.5 flex max-w-[16rem] justify-between text-xs text-muted" aria-label={`${p.replies} replies, ${p.reposts} rehowls, ${p.likes} likes`}>
          {onOpen ? (
            <button type="button" onClick={() => onOpen(p)} aria-label="Comments" className="-m-1 flex items-center gap-1 p-1">
              <MessageCircle className="size-3.5" aria-hidden /> {count(p.replies)}
            </button>
          ) : (
            <span className="flex items-center gap-1">
              <MessageCircle className="size-3.5" aria-hidden /> {count(p.replies)}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Repeat2 className="size-3.5" aria-hidden /> {count(p.reposts)}
          </span>
          <span className="flex items-center gap-1">
            <Heart className="size-3.5" aria-hidden /> {count(p.likes)}
          </span>
          {onShare ? (
            <button type="button" onClick={() => onShare(p)} aria-label="Send to a chat" className="-m-1 flex items-center p-1">
              <Send className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </p>
      </div>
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
  return (
    <section className="mt-4 min-w-0" aria-label="Critter">
      <div className="flex items-center gap-2">
        <Glyph name="critter-logo" emoji="🦗" size={34} />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-2xl leading-none">Critter</p>
          <p className="text-xs text-muted">What the country's seeing, and what the market's doing.</p>
        </div>
      </div>
      <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Feed">
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={"h-8 shrink-0 rounded-full px-3 text-[13px] " + (filter === id ? "bg-ink font-medium text-bg" : "border border-line text-muted")}>
            {label}
          </button>
        ))}
      </div>
      {posts.length ? (
        <ul className="divide-y divide-line">
          {posts.map((p) => (
            <PostRow key={p.id} p={p} now={now} onSym={setSym} onOpen={setThread} onShare={setSharing} />
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-center text-sm text-muted">{filter === "chip" ? "Bucks Wild! is off the air. Chip's back when the market opens at 6 AM ET." : filter === "town" ? "Nothing going on in Hollow Creek right now. The next story starts soon." : filter === "near" ? "Nobody near you is posting yet. Open the hunt map so Critter knows where you are, and check back: new tips come in through every two-hour window." : "Quiet out there. Check back in a few minutes."}</p>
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
