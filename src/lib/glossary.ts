/**
 * Your glossary: a word, a person's name or a place, with your note on it (what it means, who they
 * are, what or where it is). Only you see yours. In any chat, wherever one comes up it's marked (its
 * color, and a tiny icon for a person, place or thing) and tapping it shows your note.
 *
 * Kept on the server (so it's on all your phones) and on this phone (so it works with no signal).
 */
import { createServerFn } from "@tanstack/react-start";
import { create } from "zustand";
import { authMiddleware } from "@/lib/auth/middleware";

export type GlossKind = "person" | "place" | "thing";
export type GlossItem = { id: string; term: string; kind: GlossKind; note: string; at: number };

export const GLOSS_TERM_MAX = 60;
export const GLOSS_NOTE_MAX = 500;
export const GLOSS_MAX = 400;
export const GLOSS_KINDS: { kind: GlossKind; label: string; ask: string }[] = [
  { kind: "person", label: "Person", ask: "Who they are" },
  { kind: "place", label: "Place", ask: "What it is, or where" },
  { kind: "thing", label: "Word or thing", ask: "What it means" },
];

const ID_RE = /^gl_[a-z0-9]{8,24}$/;
const isKind = (k: unknown): k is GlossKind => k === "person" || k === "place" || k === "thing";
/** A term as kept: trimmed, single spaces, no line breaks. */
export const cleanTerm = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, GLOSS_TERM_MAX);

export const listGlossary = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<GlossItem[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ id: string; term: string; kind: GlossKind; note: string; updated_at: unknown }>`
      select id, term, kind, note, updated_at from glossary where user_id = ${context.userId} order by lower(term) limit ${GLOSS_MAX}
    `;
    return rows.map((r) => ({ id: r.id, term: r.term, kind: r.kind, note: r.note, at: new Date(r.updated_at as string).getTime() }));
  });

export const saveGlossTerm = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    const term = cleanTerm(String(row.term ?? ""));
    const note = String(row.note ?? "").trim().slice(0, GLOSS_NOTE_MAX);
    if (!ID_RE.test(id)) throw new Error("That entry isn't right.");
    if (term.length < 2) throw new Error("Pick a word or name (two letters or more).");
    if (!isKind(row.kind)) throw new Error("Pick person, place or thing.");
    return { id, term, kind: row.kind, note };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const count = await sql<{ n: number }>`select count(*)::int as n from glossary where user_id = ${context.userId}`;
    // The same term again (any case) replaces the one you had.
    const same = await sql<{ id: string }>`select id from glossary where user_id = ${context.userId} and lower(term) = lower(${data.term}) and id <> ${data.id}`;
    if (same.length) await sql`delete from glossary where user_id = ${context.userId} and id = ${same[0]!.id}`;
    const mine = await sql<{ id: string }>`select id from glossary where id = ${data.id} and user_id = ${context.userId}`;
    if (!mine.length && !same.length && (count[0]?.n ?? 0) >= GLOSS_MAX) throw new Error(`Your glossary holds up to ${GLOSS_MAX}. Remove one to add another.`);
    await sql`
      insert into glossary (id, user_id, term, kind, note) values (${data.id}, ${context.userId}, ${data.term}, ${data.kind}, ${data.note})
      on conflict (id) do update set term = excluded.term, kind = excluded.kind, note = excluded.note, updated_at = now()
      where glossary.user_id = ${context.userId}
    `;
    return { ok: true, replaced: same[0]?.id ?? null };
  });

export const deleteGlossTerm = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!ID_RE.test(id)) throw new Error("That entry isn't right.");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from glossary where id = ${data.id} and user_id = ${context.userId}`;
    return { ok: true };
  });

/* ---- On the phone ---- */

const KEPT = "atlas-glossary";
const kept = (): GlossItem[] => {
  try {
    const list = JSON.parse(localStorage.getItem(KEPT) || "[]") as GlossItem[];
    return Array.isArray(list) ? list.filter((g) => g && typeof g.term === "string" && isKind(g.kind)) : [];
  } catch {
    return [];
  }
};
const keep = (items: GlossItem[]) => {
  try {
    localStorage.setItem(KEPT, JSON.stringify(items));
  } catch {
    /* full: the server has it */
  }
};

type GlossState = {
  items: GlossItem[];
  loaded: boolean;
  load: () => Promise<void>;
  save: (item: Omit<GlossItem, "id" | "at"> & { id?: string }) => Promise<GlossItem>;
  remove: (id: string) => Promise<void>;
};

export const newGlossId = () => `gl_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

export const useGlossary = create<GlossState>((set, get) => ({
  items: typeof localStorage === "undefined" ? [] : kept(),
  loaded: false,
  load: async () => {
    try {
      const items = await listGlossary();
      set({ items, loaded: true });
      keep(items);
    } catch {
      set({ loaded: true });
    }
  },
  save: async (item) => {
    const term = cleanTerm(item.term);
    const id = item.id ?? get().items.find((g) => g.term.toLowerCase() === term.toLowerCase())?.id ?? newGlossId();
    const next: GlossItem = { id, term, kind: item.kind, note: item.note.trim().slice(0, GLOSS_NOTE_MAX), at: Date.now() };
    const res = await saveGlossTerm({ data: next });
    const items = [...get().items.filter((g) => g.id !== id && g.id !== res.replaced), next].sort((a, b) => a.term.localeCompare(b.term));
    set({ items });
    keep(items);
    return next;
  },
  remove: async (id) => {
    await deleteGlossTerm({ data: { id } });
    const items = get().items.filter((g) => g.id !== id);
    set({ items });
    keep(items);
  },
}));

/** Letters and digits (any language), for "a whole word" at each end of a match. */
const WORDISH = "\\p{L}\\p{N}";
let cache: { key: string; re: RegExp | null; byLower: Map<string, GlossItem> } = { key: "", re: null, byLower: new Map() };
/** One pattern for all your terms, longest first (so "New York City" wins over "New York"). */
export function glossMatcher(items: GlossItem[]) {
  const key = items.map((g) => `${g.id}|${g.term}|${g.kind}|${g.at}`).join("\n");
  if (key === cache.key) return cache;
  const terms = [...items].sort((a, b) => b.term.length - a.term.length);
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
  const re = terms.length ? new RegExp(`(?<![${WORDISH}])(${terms.map((g) => esc(g.term)).join("|")})(?![${WORDISH}])`, "giu") : null;
  cache = { key, re, byLower: new Map(terms.map((g) => [g.term.toLowerCase().replace(/\s+/g, " "), g])) };
  return cache;
}

/** Splits text into plain bits and your glossary's terms. */
export function glossSplit(text: string, items: GlossItem[]): (string | { text: string; item: GlossItem })[] {
  const { re, byLower } = glossMatcher(items);
  if (!re || !text) return [text];
  const out: (string | { text: string; item: GlossItem })[] = [];
  let last = 0;
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const item = byLower.get(m[0].toLowerCase().replace(/\s+/g, " "));
    if (!item) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ text: m[0], item });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Tapping a marked term in a chat says so; the open chat shows your note by it (chat-glossary.tsx). */
export const OPEN_GLOSS = "atlas-open-gloss";
export function openGloss(id: string, rect: DOMRect) {
  window.dispatchEvent(new CustomEvent(OPEN_GLOSS, { detail: { id, rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } } }));
}
