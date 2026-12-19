/**
 * A Critter post's comments (critter-ai.ts): the accounts weigh in, and you can comment or reply
 * to a comment; whoever you answered replies back. Your threads are yours alone.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Send, X } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { ago, type Post } from "@/lib/critter";
import { useBackClose } from "@/lib/sheet-back";
import type { Comment, Thread } from "@/lib/critter-ai";

export function CritterThread({ post, onClose }: { post: Post; onClose: () => void }) {
  useBackClose(onClose);
  const [thread, setThread] = useState<Thread | null>(null);
  const [text, setText] = useState("");
  const [to, setTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const data = { postId: post.id, handle: post.who.handle, text: post.text };
  useEffect(() => {
    let live = true;
    void import("@/lib/critter-ai")
      .then(({ openThread }) => openThread({ data }))
      .then((t) => live && setThread(t))
      .catch(() => live && setThread({ comments: [], left: 0, ai: false, pending: [] }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);
  // While it's open, look again now and then: a reply may have turned up.
  useEffect(() => {
    if (!thread?.pending.length) return;
    const t = window.setInterval(() => {
      // In the background, the reply's notification (scheduled) covers it.
      if (document.visibilityState === "hidden") return;
      void import("@/lib/critter-ai")
        .then(({ openThread }) => openThread({ data }))
        .then(setThread)
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread?.pending.length, post.id]);
  // A notification when each reply arrives (the phone app), so you needn't sit and wait.
  useEffect(() => {
    if (!thread?.pending.length) return;
    void import("@/lib/hunt-notify").then(({ scheduleHuntNotes }) =>
      scheduleHuntNotes(thread.pending.map((r) => ({ key: `critter:${r.id}`, at: r.at, title: `${r.name} replied on Critter`, body: `@${r.who} answered you. Open Critter to see what they said.`, open: { open: "critter" as const, post: JSON.stringify({ ...post, replies: 0, reposts: 0, likes: 0 }) } }))),
    );
  }, [thread?.pending]);
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const { replyCritter } = await import("@/lib/critter-ai");
      setThread(await replyCritter({ data: { ...data, reply: text.trim(), parentId: to?.id ?? null } }));
      setText("");
      setTo(null);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't send.");
    } finally {
      setBusy(false);
    }
  };
  // Replies sit under what they answer.
  const kids = (id: string | null) => (thread?.comments ?? []).filter((c) => c.parentId === id);
  const Row = ({ c, depth }: { c: Comment; depth: number }) => (
    <li className="min-w-0">
      <div className="flex min-w-0 gap-2 py-2" style={{ paddingLeft: Math.min(depth, 3) * 18 }}>
        <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-elevated text-base">{c.glyph ? <Glyph name={c.glyph} emoji={c.emoji} size={32} className="rounded-full" paper={c.glyph.startsWith("cast-")} /> : c.emoji}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px]">
            <b>{c.mine ? "You" : c.name}</b> <span className="text-muted">{c.mine ? "" : `@${c.who} · `}{ago(c.at)}</span>
          </p>
          <p className="break-words text-[14px] leading-snug">{c.text}</p>
          {!c.mine && thread?.ai ? (
            <button
              type="button"
              onClick={() => {
                setTo(c);
                input.current?.focus();
              }}
              className="mt-0.5 text-[12px] text-muted"
            >
              Reply
            </button>
          ) : null}
        </div>
      </div>
      <ul>{kids(c.id).map((k) => <Row key={k.id} c={k} depth={depth + 1} />)}</ul>
    </li>
  );
  return createPortal(
    <div className="journal hollow-paper fixed inset-0 z-[70] flex flex-col journal-screen bg-bg text-ink" role="dialog" aria-label="Comments">
      <div className="flex items-center gap-2 border-b border-line px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <p className="min-w-0 flex-1 font-serif text-xl">Comments</p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center rounded-full border border-line">
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3">
        {/* The post itself, set apart from the comments under it. */}
        <article className="mt-3 flex gap-3 rounded-card border border-line bg-surface p-3" aria-label="The post">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-elevated text-xl">
            {post.who.glyph ? <Glyph name={post.who.glyph} emoji={post.who.emoji} size={44} className="rounded-full" paper={post.who.glyph.startsWith("cast-")} /> : post.who.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px]">
              <b>{post.who.name}</b> <span className="text-muted">@{post.who.handle}</span>
            </p>
            <p className="mt-0.5 break-words text-[16px] leading-snug">{post.text}</p>
          </div>
        </article>
        <p className="mt-4 flex items-center gap-2 border-b border-line pb-2 text-xs font-semibold tracking-widest text-faint uppercase">
          {thread?.comments.length ? `${thread.comments.length} comment${thread.comments.length === 1 ? "" : "s"}` : "Comments"}
        </p>
        {!thread ? (
          <p className="py-6 text-center text-sm text-muted">Loading the comments…</p>
        ) : thread.comments.length ? (
          <ul className="divide-y divide-line">{kids(null).map((c) => <Row key={c.id} c={c} depth={0} />)}</ul>
        ) : (
          <p className="py-6 text-center text-sm text-muted">{thread.ai ? "No comments yet. Say something." : "Comments are quiet right now."}</p>
        )}
      </div>
      {thread?.ai ? (
        <div className="border-t border-line px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {to ? (
            <p className="mb-1 flex items-center gap-2 text-[12px] text-muted">
              Replying to @{to.who}
              <button type="button" onClick={() => setTo(null)} className="underline">
                cancel
              </button>
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 280))}
              onKeyDown={(e) => e.key === "Enter" && void send()}
              placeholder={to ? `Reply to @${to.who}` : `Reply to @${post.who.handle}`}
              aria-label="Your comment"
              className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-[15px] outline-none"
            />
            <button type="button" aria-label="Send" disabled={busy || !text.trim() || thread.left <= 0} onClick={() => void send()} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-white disabled:opacity-40">
              <Send className="size-4" />
            </button>
          </div>
          <p className="mt-1 text-[11px] text-faint">
            {busy ? "Sending…" : note ?? (thread.pending.length ? `${thread.pending.map((r) => `@${r.who}`).join(", ")} will get back to you. We'll let you know.` : `Only you see your comments. ${thread.left} replies left today.`)}
          </p>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
