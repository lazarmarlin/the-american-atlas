/**
 * A Critter post's comments (critter-ai.ts): the accounts weigh in, and you can comment or reply
 * to a comment; whoever you answered replies back. Your threads are yours alone.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Send, X, ArrowLeft } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { ago, type Post } from "@/lib/critter";
import { useBackClose } from "@/lib/sheet-back";
import type { Comment, Thread } from "@/lib/critter-ai";
import { CRITTER } from "@/lib/critter-look";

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
      <div className="flex min-w-0 gap-2.5 py-2.5" style={{ marginLeft: Math.min(depth, 3) * 16, paddingLeft: depth ? 10 : 0, borderLeft: depth ? `2px solid ${CRITTER.line}` : undefined }}>
        <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full text-base" style={{ background: "#efeadc" }}>{c.glyph ? <Glyph name={c.glyph} emoji={c.emoji} size={32} className="rounded-full" paper={c.glyph.startsWith("cast-")} /> : c.emoji}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px]" style={{ color: CRITTER.muted }}>
            <b style={{ color: c.mine ? CRITTER.moss2 : CRITTER.ink }}>{c.mine ? "You" : c.name}</b> {c.mine ? "" : `@${c.who} · `}
            {ago(c.at)}
          </p>
          <p className="mt-0.5 break-words text-[14.5px] leading-snug" style={{ color: CRITTER.ink }}>
            {c.text}
          </p>
          {!c.mine && thread?.ai ? (
            <button
              type="button"
              onClick={() => {
                setTo(c);
                input.current?.focus();
              }}
              className="mt-0.5 -ml-1 h-7 rounded-full px-1 text-[12.5px] font-medium"
              style={{ color: CRITTER.moss2 }}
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
    <div className="journal hollow-paper journal-screen fixed inset-0 z-[70] flex flex-col bg-bg" style={{ color: CRITTER.ink }} role="dialog" aria-label="Comments">
      <div className="relative flex items-center gap-3 border-b px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5" style={{ borderColor: "rgba(42,38,32,.16)" }}>
        <button type="button" aria-label="Close" onClick={onClose} className="screen-back">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[20px] leading-tight font-semibold">Comments</p>
          <p className="truncate text-[12.5px]" style={{ color: CRITTER.muted }}>
            On @{post.who.handle}&rsquo;s post
          </p>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {/* The post itself, set apart from the comments under it. */}
        <article className="flex gap-3 border-b py-3" style={{ borderColor: "rgba(42,38,32,.16)" }} aria-label="The post">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full text-xl" style={{ background: "#efeadc" }}>
            {post.who.glyph ? <Glyph name={post.who.glyph} emoji={post.who.emoji} size={44} className="rounded-full" paper={post.who.glyph.startsWith("cast-")} /> : post.who.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px]" style={{ color: CRITTER.muted }}>
              <b style={{ color: CRITTER.ink }}>{post.who.name}</b> @{post.who.handle}
            </p>
            <p className="mt-1 break-words text-[16px] leading-snug">{post.text}</p>
          </div>
        </article>
        <p className="mt-3 text-[13px] font-semibold" style={{ color: CRITTER.muted }}>
          {thread?.comments.length ? `${thread.comments.length} comment${thread.comments.length === 1 ? "" : "s"}` : "Comments"}
        </p>
        {!thread ? (
          <p className="py-6 text-center text-sm" style={{ color: CRITTER.muted }}>Loading the comments…</p>
        ) : thread.comments.length ? (
          <ul className="divide-y divide-[#2a262021]">{kids(null).map((c) => <Row key={c.id} c={c} depth={0} />)}</ul>
        ) : (
          <p className="py-6 text-center text-sm" style={{ color: CRITTER.muted }}>{thread.ai ? "No comments yet. Say something." : "Comments are quiet right now."}</p>
        )}
      </div>
      {thread?.ai ? (
        <div className="border-t px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]" style={{ borderColor: "rgba(42,38,32,.16)" }}>
          {to ? (
            <p className="mb-1 flex items-center gap-2 text-[12px]" style={{ color: CRITTER.muted }}>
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
              className="h-11 min-w-0 flex-1 rounded-full border px-4 text-[15px] outline-none"
              style={{ borderColor: CRITTER.line, background: CRITTER.paper, color: CRITTER.ink }}
            />
            <button type="button" aria-label="Send" disabled={busy || !text.trim() || thread.left <= 0} onClick={() => void send()} className="grid size-11 shrink-0 place-items-center rounded-full text-white disabled:opacity-40" style={{ background: CRITTER.moss2 }}>
              <Send className="size-4" />
            </button>
          </div>
          <p className="mt-1 text-[12px]" style={{ color: CRITTER.muted }}>
            {busy ? "Sending…" : note ?? (thread.pending.length ? `${thread.pending.map((r) => `@${r.who}`).join(", ")} will get back to you. We'll let you know.` : `Only you see your comments. ${thread.left} replies left today.`)}
          </p>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
