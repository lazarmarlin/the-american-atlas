/**
 * Ask AI in a chat: a little card to type a question into; the answer comes back on the card, and
 * "Send to chat" puts it in the chat as an AI card everyone can read (with where it looked).
 * The server side is src/lib/chat-ai.ts.
 */
import { useEffect, useRef, useState } from "react";
import { ExternalLink, RotateCcw, Send, Sparkles } from "lucide-react";
import { BottomSheet } from "@/components/sheet";
import { askAi, type AiAnswer } from "@/lib/chat-ai";
import type { ChatAi } from "@/lib/messages";
import { useBackClose } from "@/lib/sheet-back";

/** A few to start from. */
const STARTERS = ["Cheap places to stay near here tonight?", "What's worth stopping for on the way?", "Is anything good open late around here?", "How long's the drive to the next big city?"];

export function AskAiSheet({ near, onSend, onClose }: { near: { label: string; state: string } | null; onSend: (answer: AiAnswer) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useBackClose(onClose);
  useEffect(() => {
    window.setTimeout(() => box.current?.focus(), 250);
  }, []);

  async function ask(question = q) {
    const text = question.trim();
    if (!text || busy) return;
    setQ(text);
    setBusy(true);
    setErr(null);
    setAnswer(null);
    try {
      const res = await askAi({ data: { q: text, near } });
      setAnswer(res);
      setLeft(res.left);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The AI couldn't answer that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet title="Ask AI" onClose={onClose} tall>
      <div className="overflow-y-auto px-4 pb-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <textarea
            ref={box}
            value={q}
            onChange={(e) => setQ(e.target.value.slice(0, 400))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask();
              }
            }}
            rows={2}
            aria-label="Your question"
            placeholder="Ask anything: hotels, what's open, how far, settle a bet…"
            enterKeyHint="search"
            className="block max-h-32 min-h-16 w-full resize-none rounded-2xl border border-line bg-bg px-3.5 py-2.5 text-base leading-snug outline-none placeholder:text-faint focus:border-muted/60"
          />
          <button type="submit" disabled={!q.trim() || busy} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-medium text-bg disabled:opacity-40">
            <Sparkles className={"size-4 " + (busy ? "animate-pulse" : "")} />
            {busy ? "Looking it up…" : answer ? "Ask again" : "Ask"}
          </button>
        </form>
        {!answer && !busy && !err ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {STARTERS.map((s) => (
              <button key={s} type="button" onClick={() => void ask(s)} className="rounded-full border border-line px-3 py-1.5 text-left text-xs text-muted">
                {s}
              </button>
            ))}
          </div>
        ) : null}
        {busy ? (
          <div className="mt-4 space-y-2" aria-hidden>
            {[90, 75, 82].map((w, i) => (
              <div key={i} className="h-3 animate-pulse rounded-full bg-elevated" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : null}
        {err ? (
          <p role="alert" className="mt-3 rounded-xl bg-elevated px-3 py-2 text-sm">
            {err}
          </p>
        ) : null}
        {answer ? (
          <div className="mt-4">
            <AiAnswerBody ai={{ q: answer.q, a: answer.a, s: answer.sources }} />
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => onSend(answer)} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-medium text-accent-ink">
                <Send className="size-4" />
                Send to chat
              </button>
              <button
                type="button"
                aria-label="Ask something else"
                onClick={() => {
                  setAnswer(null);
                  setQ("");
                  box.current?.focus();
                }}
                className="grid size-11 shrink-0 place-items-center rounded-full border border-line"
              >
                <RotateCcw className="size-4" />
              </button>
            </div>
            <p className="mt-2 text-center text-[11px] text-faint">Only you see this till you send it.{left !== null ? ` ${left} questions left today.` : ""}</p>
          </div>
        ) : null}
      </div>
    </BottomSheet>
  );
}

/** The answer's words: paragraphs, and lines starting "- " as a list. */
function AnswerText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-2 text-[15px] leading-snug">
      {blocks.map((block, i) => {
        const lines = block.split("\n").filter((l) => l.trim());
        if (lines.length && lines.every((l) => /^\s*([-•*]|\d+[.)])\s+/.test(l)))
          return (
            <ul key={i} className="space-y-1 pl-1">
              {lines.map((l, j) => (
                <li key={j} className="flex gap-2">
                  <span aria-hidden className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-current opacity-50" />
                  <span>{l.replace(/^\s*([-•*]|\d+[.)])\s+/, "").replace(/\*\*(.+?)\*\*/g, "$1")}</span>
                </li>
              ))}
            </ul>
          );
        return <p key={i}>{block.replace(/\*\*(.+?)\*\*/g, "$1")}</p>;
      })}
    </div>
  );
}

function AiAnswerBody({ ai }: { ai: ChatAi }) {
  return (
    <div>
      <p className="mb-2 text-sm text-muted italic">“{ai.q}”</p>
      <AnswerText text={ai.a} />
      {ai.s.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Sources">
          {ai.s.map((src) => (
            <a key={src.url} href={src.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 rounded-full bg-elevated px-2.5 py-1 text-[11px] text-muted">
              <ExternalLink className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{hostOf(src.url)}</span>
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "source";
  }
};

/** An AI answer in the chat: its own card (who asked, the question, the answer, where it looked). */
export function AiCard({ ai, from, mine }: { ai: ChatAi; from: string; mine: boolean }) {
  return (
    <div className="w-[min(19rem,74vw)] overflow-hidden rounded-2xl border border-line bg-surface text-ink">
      <div className="flex items-center gap-2 border-b border-line bg-[linear-gradient(90deg,#7c6fd61f,#e36a9a1a)] px-3 py-2">
        <span className="grid size-6 place-items-center rounded-full bg-[linear-gradient(135deg,#7c6fd6,#e36a9a)] text-white">
          <Sparkles className="size-3.5" aria-hidden />
        </span>
        <p className="min-w-0 flex-1 truncate text-[11px] tracking-[0.12em] text-muted uppercase">AI answer · asked by {mine ? "you" : from}</p>
      </div>
      <div className="px-3 py-2.5">
        <AiAnswerBody ai={ai} />
      </div>
    </div>
  );
}
