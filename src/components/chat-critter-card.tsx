/**
 * A Critter post sent to a chat (critter-share.ts), drawn like it is on Critter: who, when, the
 * post (its $TICKERS tappable). Tapping it opens its comments. Loaded only for such a message.
 */
import { useState, type ReactNode } from "react";
import { BadgeCheck, Tv } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { CritterThread } from "@/components/hunt-critter-thread";
import { ago, chipResult } from "@/lib/critter";
import { readCritterShare } from "@/lib/critter-share";
import { tickerIn } from "@/lib/exchange-tickers";
import { openTicker } from "@/components/chat-ticker-event";

function Words({ text }: { text: string }): ReactNode {
  return text.split(/(\$[A-Za-z]{3,4}\b)/g).map((part, i) => {
    const sym = tickerIn(part);
    return sym ? (
      <button
        key={i}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openTicker(sym);
        }}
        className="font-semibold text-accent"
      >
        {part}
      </button>
    ) : (
      <span key={i}>{part}</span>
    );
  });
}

export default function ChatCritterCard({ body }: { body: string }) {
  const post = readCritterShare(body);
  const [open, setOpen] = useState(false);
  if (!post) return <p className="break-words whitespace-pre-wrap">{body}</p>;
  const result = chipResult(post);
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-label={`Critter post by ${post.who.name}`}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => e.key === "Enter" && setOpen(true)}
        className="block w-full min-w-0 cursor-pointer text-left"
      >
        <p className="mb-1 flex items-center gap-1 text-[11px] tracking-[0.12em] text-faint uppercase">
          <Glyph name="critter-logo" emoji="🦗" size={14} /> Critter
        </p>
        <div className="flex min-w-0 gap-2">
          <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-elevated text-lg">
            {post.who.glyph ? <Glyph name={post.who.glyph} emoji={post.who.emoji} size={32} className="rounded-full" paper={post.who.glyph.startsWith("cast-")} /> : post.who.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 items-center gap-1 text-[13px]">
              <span className="truncate font-semibold">{post.who.name}</span>
              {post.who.badge === "tv" ? <Tv className="size-3 shrink-0 text-accent" aria-label="On TV" /> : post.who.badge ? <BadgeCheck className="size-3 shrink-0 text-[#4c8fd6]" aria-label="Verified" /> : null}
            </p>
            <p className="truncate text-[11px] text-muted">
              @{post.who.handle}
              {post.at ? ` · ${ago(post.at, Date.now())}` : ""}
            </p>
          </div>
        </div>
        <p className="mt-1.5 break-words whitespace-pre-wrap">
          <Words text={post.text} />
        </p>
        {result ? (
          <p className={"mt-1 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-medium " + (result === "wrong" ? "bg-[#e2553f]/15 text-[#e2553f]" : "bg-[#4caf6e]/15 text-[#4caf6e]")}>
            {result === "wrong" ? `Readers added context: $${post.sym} went ${post.call === "up" ? "down" : "up"}.` : "Readers added context: he was right. Huh."}
          </p>
        ) : null}
        <p className="mt-1 text-[11px] text-muted">Tap for comments</p>
      </div>
      {open ? <CritterThread post={post} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
