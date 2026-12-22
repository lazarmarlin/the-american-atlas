/**
 * The glossary in a chat (glossary.ts): your terms marked where they come up, the note that opens
 * when you tap one, and the sheets for adding, editing and looking through them.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MapPin, Tag, User } from "lucide-react";
import { GLOSS_KINDS, GLOSS_NOTE_MAX, GLOSS_TERM_MAX, OPEN_GLOSS, cleanTerm, openGloss, useGlossary, type GlossItem, type GlossKind } from "@/lib/glossary";

export function GlossIcon({ kind, className = "size-[11px]" }: { kind: GlossKind; className?: string }) {
  return kind === "person" ? <User className={className} /> : kind === "place" ? <MapPin className={className} /> : <Tag className={className} />;
}
const kindLabel = (k: GlossKind) => GLOSS_KINDS.find((g) => g.kind === k)!.label;

/** A term in a message: its own color (person, place or thing), a tiny icon after it, and tap for your note. */
export function GlossWord({ text, item }: { text: string; item: GlossItem }) {
  return (
    <button
      type="button"
      data-gloss={item.kind}
      onClick={(e) => {
        e.stopPropagation();
        openGloss(item.id, e.currentTarget.getBoundingClientRect());
      }}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label={`${text}: ${kindLabel(item.kind).toLowerCase()} in your glossary`}
      className={`gloss-word gloss-${item.kind}`}
    >
      {text}
      <span className="gloss-mark" aria-hidden>
        <GlossIcon kind={item.kind} className="size-[9px]" />
      </span>
    </button>
  );
}

/** Your note, in a little bubble by the word you tapped. */
export function GlossBubble({ onEdit }: { onEdit: (item: GlossItem) => void }) {
  const items = useGlossary((s) => s.items);
  const [open, setOpen] = useState<{ id: string; rect: { left: number; top: number; right: number; bottom: number } } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = (e: Event) => setOpen((e as CustomEvent).detail);
    window.addEventListener(OPEN_GLOSS, show);
    return () => window.removeEventListener(OPEN_GLOSS, show);
  }, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(null);
    };
    const gone = () => setOpen(null);
    // (After this tap: the next one, anywhere else, closes it.)
    const t = window.setTimeout(() => window.addEventListener("pointerdown", away, true), 0);
    window.addEventListener("scroll", gone, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("scroll", gone, true);
    };
  }, [open]);
  const item = open ? items.find((g) => g.id === open.id) : null;
  if (!open || !item || typeof document === "undefined") return null;
  const width = Math.min(280, window.innerWidth - 24);
  const mid = (open.rect.left + open.rect.right) / 2;
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, mid - width / 2));
  const above = open.rect.top > 190;
  const arrow = Math.max(14, Math.min(width - 14, mid - left));
  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label={`${item.term}, from your glossary`}
      className={`gloss-bubble gloss-${item.kind} fixed z-[70] rounded-2xl border border-line bg-surface p-3 text-ink shadow-2xl`}
      style={{ left, width, ...(above ? { bottom: window.innerHeight - open.rect.top + 10 } : { top: open.rect.bottom + 10 }) }}
    >
      <span className={"gloss-arrow " + (above ? "gloss-arrow-down" : "gloss-arrow-up")} style={{ left: arrow }} aria-hidden />
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-muted">
        <span className="gloss-chip">
          <GlossIcon kind={item.kind} className="size-3" />
        </span>
        {kindLabel(item.kind)}
      </div>
      <p className="mt-1 text-[16px] leading-tight font-bold">{item.term}</p>
      {item.note ? <p className="mt-1 text-[14px] leading-snug whitespace-pre-line">{item.note}</p> : <p className="mt-1 text-[13.5px] text-faint">No note yet.</p>}
      <button
        type="button"
        className="mt-2 text-[13px] font-semibold text-accent"
        onClick={() => {
          setOpen(null);
          onEdit(item);
        }}
      >
        Edit
      </button>
    </div>,
    document.body,
  );
}

/** A message's words, to pick the term from (one, or a few in a row). */
function wordsOf(text: string) {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*[\p{L}\p{N}]|[\p{L}\p{N}]/gu) ?? [];
}

/**
 * Adding or editing an entry. From a message: its words to tap (one word, or tap a second for the
 * words between), starting with the one you held. Or just type it.
 */
export function GlossEditor({ item, from, start, onDone }: { item?: GlossItem | null; from?: string; start?: string | null; onDone: (note?: string) => void }) {
  const save = useGlossary((s) => s.save);
  const remove = useGlossary((s) => s.remove);
  const items = useGlossary((s) => s.items);
  const words = useMemo(() => (from ? wordsOf(from).slice(0, 80) : []), [from]);
  const startAt = start ? words.findIndex((w) => w.toLowerCase() === start.toLowerCase()) : -1;
  const [pick, setPick] = useState<[number, number] | null>(startAt >= 0 ? [startAt, startAt] : null);
  const [term, setTerm] = useState(item?.term ?? (startAt >= 0 ? words[startAt]! : ""));
  const [kind, setKind] = useState<GlossKind>(item?.kind ?? (start && /^\p{Lu}/u.test(start) ? "person" : "thing"));
  const [note, setNote] = useState(item?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Already in your glossary (typed or picked): its note comes up to edit.
  const existing = !item ? items.find((g) => g.term.toLowerCase() === cleanTerm(term).toLowerCase()) : null;
  const lastExisting = useRef<string | null>(null);
  useEffect(() => {
    if (existing && lastExisting.current !== existing.id) {
      lastExisting.current = existing.id;
      setKind(existing.kind);
      setNote(existing.note);
    }
  }, [existing]);
  const tapWord = (i: number) => {
    let next: [number, number] | null;
    if (!pick) next = [i, i];
    else if (pick[0] === i && pick[1] === i) next = null;
    else if (pick[0] === pick[1] && Math.abs(i - pick[0]) <= 5) next = [Math.min(i, pick[0]), Math.max(i, pick[0])];
    else next = [i, i];
    setPick(next);
    setTerm(next ? words.slice(next[0], next[1] + 1).join(" ") : "");
  };
  const ask = GLOSS_KINDS.find((g) => g.kind === kind)!.ask;
  const editing = item ?? existing ?? null;
  return (
    <div className="flex flex-col gap-3" data-testid="gloss-editor">
      {words.length ? (
        <div>
          <p className="text-[12.5px] text-muted">Tap a word, or two to take the words between.</p>
          <div className="mt-1.5 flex max-h-32 flex-wrap gap-1 overflow-y-auto">
            {words.map((w, i) => {
              const on = pick && i >= pick[0] && i <= pick[1];
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => tapWord(i)}
                  aria-pressed={Boolean(on)}
                  className={"rounded-full border px-2.5 py-1 text-[14px] " + (on ? "border-accent bg-accent text-accent-ink" : "border-line bg-bg")}
                >
                  {w}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      <label className="flex flex-col gap-1">
        <span className="text-[12.5px] text-muted">Word or name</span>
        <input
          value={term}
          maxLength={GLOSS_TERM_MAX}
          onChange={(e) => {
            setTerm(e.target.value);
            setPick(null);
          }}
          placeholder="Aunt Ruth, Mount Davis, gnarly…"
          className="h-11 rounded-lg border border-line bg-bg px-3 text-[15px] text-ink outline-none"
        />
      </label>
      <div role="radiogroup" aria-label="What it is" className="grid grid-cols-3 gap-1.5">
        {GLOSS_KINDS.map((g) => (
          <button
            key={g.kind}
            type="button"
            role="radio"
            aria-checked={kind === g.kind}
            onClick={() => setKind(g.kind)}
            className={`gloss-${g.kind} flex flex-col items-center gap-0.5 rounded-xl border py-2 text-[13px] font-semibold ` + (kind === g.kind ? "gloss-picked" : "border-line")}
          >
            <GlossIcon kind={g.kind} className="size-4" />
            {g.label}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-[12.5px] text-muted">{ask}</span>
        <textarea
          value={note}
          maxLength={GLOSS_NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder={kind === "person" ? "My cousin in Tulsa; the one with the boat" : kind === "place" ? "The diner off Route 9 in Bristol" : "What it means"}
          className="rounded-lg border border-line bg-bg px-3 py-2 text-[15px] text-ink outline-none"
        />
      </label>
      {existing ? <p className="-mt-1 text-[12.5px] text-muted">"{existing.term}" is in your glossary: saving changes it.</p> : null}
      {err ? <p className="text-[13px] text-red-600">{err}</p> : null}
      <button
        type="button"
        disabled={busy || cleanTerm(term).length < 2}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            const saved = await save({ id: editing?.id, term, kind, note });
            onDone(`"${saved.term}" is in your glossary.`);
          } catch (e) {
            setErr(e instanceof Error ? e.message : "Couldn't save it.");
          } finally {
            setBusy(false);
          }
        }}
        className="h-11 rounded-lg bg-accent text-[15px] font-bold text-accent-ink disabled:opacity-50"
      >
        {editing ? "Save changes" : "Add to glossary"}
      </button>
      {editing ? (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await remove(editing.id);
              onDone(`"${editing.term}" is out of your glossary.`);
            } catch (e) {
              setErr(e instanceof Error ? e.message : "Couldn't remove it.");
              setBusy(false);
            }
          }}
          className="-mt-1 h-9 text-[13.5px] text-red-600"
        >
          Remove from glossary
        </button>
      ) : null}
    </div>
  );
}

/** Everything in your glossary, to look through and change. */
export function GlossList({ onEdit, onAdd }: { onEdit: (item: GlossItem) => void; onAdd: () => void }) {
  const items = useGlossary((s) => s.items);
  const [q, setQ] = useState("");
  const shown = q.trim() ? items.filter((g) => `${g.term} ${g.note}`.toLowerCase().includes(q.trim().toLowerCase())) : items;
  return (
    <div className="flex flex-col gap-2" data-testid="gloss-list">
      <p className="text-[13px] text-muted">Only you see these. Wherever one comes up in a chat, it's marked: tap it for your note.</p>
      {items.length > 6 ? (
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your glossary" className="h-10 rounded-lg border border-line bg-bg px-3 text-[14px] text-ink outline-none" />
      ) : null}
      {items.length ? (
        <ul className="flex flex-col">
          {shown.map((g) => (
            <li key={g.id}>
              <button type="button" onClick={() => onEdit(g)} className="flex w-full items-start gap-2.5 border-b border-line py-2.5 text-left">
                <span className={`gloss-chip gloss-${g.kind} mt-0.5`}>
                  <GlossIcon kind={g.kind} className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{g.term}</span>
                  <span className="block truncate text-[13px] text-muted">{g.note || "No note yet"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-3 text-[14px]">Nothing yet. Hold a message and pick "Add to glossary", or add one here.</p>
      )}
      <button type="button" onClick={onAdd} className="h-11 rounded-lg border border-line text-[14.5px] font-semibold">
        Add a word or name
      </button>
    </div>
  );
}

/** The word under a finger (for "Add to glossary": the one you held starts picked). */
export function wordAtPoint(x: number, y: number): string | null {
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  let node: Node | null = null;
  let offset = 0;
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y);
    if (p) ({ offsetNode: node, offset } = p);
  } else if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(x, y);
    if (r) ({ startContainer: node, startOffset: offset } = r);
  }
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  const text = node.textContent ?? "";
  const isW = (c: string | undefined) => !!c && /[\p{L}\p{N}'’-]/u.test(c);
  let a = offset;
  let b = offset;
  while (a > 0 && isW(text[a - 1])) a--;
  while (b < text.length && isW(text[b])) b++;
  const w = text.slice(a, b).replace(/^['’-]+|['’-]+$/g, "");
  return w.length ? w : null;
}
