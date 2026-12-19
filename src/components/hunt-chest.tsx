/**
 * Your chest (tap it in your room): what's inside, what's in your bag, and moving things between
 * them. It opens only at your home; every move checks where you are (chest.ts).
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDownToLine, ArrowUpFromLine, Loader2, X } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { readExactLocation } from "@/lib/nearby";
import { huntFix } from "@/lib/hunt-fix";
import { GEAR_GLYPHS, GEAR_NAMES, type GearKind } from "@/lib/hunt-supplies";
import { INGREDIENT_GLYPHS, INGREDIENT_NAMES, type Ingredient } from "@/lib/hunt-recipes";
import type { Chest } from "@/lib/chest";
import type { HuntBag } from "@/lib/hunt";

type Row = { item: string; name: string; emoji: string; n: number };

function label(item: string): { name: string; emoji: string } {
  if (item === "film") return { name: "Film (rolls)", emoji: "🎞️" };
  const [kind, ...rest] = item.split(":");
  const name = rest.join(":");
  if (kind === "gear") return { name: GEAR_NAMES[name as GearKind] ?? name, emoji: GEAR_GLYPHS[name as GearKind] ?? "🎒" };
  if (kind === "ing") return { name: INGREDIENT_NAMES[name as Ingredient] ?? name, emoji: INGREDIENT_GLYPHS[name as Ingredient] ?? "🥫" };
  if (kind === "spec") return { name, emoji: "⭐" };
  return { name: `${name} (cooked)`, emoji: "🍲" };
}

function bagRows(bag: HuntBag, film: number): Row[] {
  const out: Row[] = [];
  const add = (item: string, n: number) => n > 0 && out.push({ item, n, ...label(item) });
  for (const [k, n] of Object.entries(bag.gear)) add(`gear:${k}`, n ?? 0);
  for (const [k, n] of Object.entries(bag.ingredients)) add(`ing:${k}`, n ?? 0);
  for (const [k, n] of Object.entries(bag.specials)) add(`spec:${k}`, n);
  for (const [k, n] of Object.entries(bag.bait)) add(`bait:${k}`, n);
  add("film", Math.floor(film / 12));
  return out;
}

export function ChestSheet({ name, onBag, onClose }: { name: string; onBag?: (bag: HuntBag) => void; onClose: () => void }) {
  useBackClose(onClose);
  const [chest, setChest] = useState<Chest | null>(null);
  const [where, setWhere] = useState<{ lat: number; lon: number; accuracy: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        // The hunt's live location if it's fresh; else a reading now.
        const live0 = huntFix();
        const at = live0
          ? { lat: live0.lat, lon: live0.lon, accuracy: live0.accuracy ?? 30 }
          : await readExactLocation().then((fix) => ({ lat: fix.lat, lon: fix.lon, accuracy: fix.feet / 3.28 }));
        if (!live) return;
        setWhere(at);
        const { openChest } = await import("@/lib/chest");
        const c = await openChest({ data: at });
        if (live) setChest(c);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : "Couldn't open the chest.");
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const move = async (item: string, n: number, dir: "in" | "out") => {
    if (!where) return;
    setBusy(true);
    setNote(null);
    try {
      const { moveChest } = await import("@/lib/chest");
      const c = await moveChest({ data: { ...where, item, n, dir } });
      setChest(c);
      onBag?.(c.bag);
      if (item === "film") void import("@/lib/hunt-wallet").then(({ loadWallet }) => loadWallet());
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  };

  const inside: Row[] = chest ? Object.entries(chest.items).map(([item, n]) => ({ item, n, ...label(item) })) : [];
  const carried = chest ? bagRows(chest.bag, chest.film) : [];
  const free = chest ? chest.space - chest.used : 0;
  return createPortal(
    <div role="dialog" aria-label={name} className="journal hollow-paper fixed inset-0 z-[80] flex flex-col overflow-x-hidden overflow-y-auto journal-screen bg-bg text-ink">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-2xl leading-tight">{name}</h2>
          <p className="text-xs text-muted">{chest ? `${chest.used} of ${chest.space} spaces used · only you can open it` : "Only you can open it, and only at home."}</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full border border-line">
          <X className="size-5" />
        </button>
      </div>
      <div className="mx-auto w-full max-w-md px-4 pb-10">
        {!chest && !error ? (
          <p className="mt-8 flex items-center justify-center gap-2 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Checking you're home…
          </p>
        ) : null}
        {error ? (
          <div className="mt-6 rounded-card border border-line bg-surface p-4 text-center">
            <p className="text-3xl" aria-hidden>
              🔒
            </p>
            <p className="mt-2 text-[15px]">{error}</p>
          </div>
        ) : null}
        {chest ? (
          <>
            <section className="mt-4">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">In the chest</p>
              {inside.length ? (
                <ul className="mt-1 divide-y divide-line">
                  {inside.map((r) => (
                    <li key={r.item} className="flex min-w-0 items-center gap-2 py-2">
                      <span className="w-6 shrink-0 text-center text-lg" aria-hidden>
                        {r.emoji}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14px]">
                        {r.name} <span className="text-muted">× {r.n}</span>
                      </span>
                      <button type="button" disabled={busy} onClick={() => void move(r.item, 1, "out")} className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-line px-3 text-[13px] disabled:opacity-50">
                        <ArrowUpFromLine className="size-3.5" aria-hidden /> Take 1
                      </button>
                      {r.n > 1 ? (
                        <button type="button" disabled={busy} onClick={() => void move(r.item, Math.min(50, r.n), "out")} className="h-9 shrink-0 rounded-full border border-line px-3 text-[13px] disabled:opacity-50">
                          All
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted">Empty. Store things from your bag below.</p>
              )}
            </section>
            <section className="mt-6">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">In your bag</p>
              {carried.length ? (
                <ul className="mt-1 divide-y divide-line">
                  {carried.map((r) => (
                    <li key={r.item} className="flex min-w-0 items-center gap-2 py-2">
                      <span className="w-6 shrink-0 text-center text-lg" aria-hidden>
                        {r.emoji}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14px]">
                        {r.name} <span className="text-muted">× {r.n}</span>
                      </span>
                      <button type="button" disabled={busy || free < 1} onClick={() => void move(r.item, 1, "in")} className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-line px-3 text-[13px] disabled:opacity-50">
                        <ArrowDownToLine className="size-3.5" aria-hidden /> Store 1
                      </button>
                      {r.n > 1 ? (
                        <button type="button" disabled={busy || free < 2} onClick={() => void move(r.item, Math.min(50, r.n, free), "in")} className="h-9 shrink-0 rounded-full border border-line px-3 text-[13px] disabled:opacity-50">
                          All
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted">Your bag's empty.</p>
              )}
            </section>
            {note ? <p className="mt-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
            <p className="mt-4 text-xs text-faint">Gear, ingredients, local specialties, cooked bait and rolls of film go in a chest. Your bag still holds only so much, so stock up here before a big hunt.</p>
          </>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
