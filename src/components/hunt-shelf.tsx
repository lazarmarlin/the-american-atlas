/**
 * The Shelf: rows of wooden shelves with a glass jar for every creature you've found a specimen of
 * (a hair tuft, a feather, a scale…), and the charms you make from them and wear. A page of the journal,
 * the jars in a wooden specimen cabinet on it. Open from the backpack or your station.
 */
import { SheetGrab, useSwipeDown } from "@/components/sheet-grab";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import { creatureById, SHOWN_CREATURES, type Creature } from "@/lib/cryptids";
import { OUTLINES } from "@/lib/cryptid-outlines";
import { useCreatureArt } from "@/lib/cryptid-art";
import { charmWords, CHARM_MS, PART_GLYPH, partName } from "@/lib/hunt-charms";
import { keepShelf as keep, shelfLab, useShelf } from "@/lib/hunt-shelf";
import { buildTime } from "@/lib/hunt-level";
import type { Shelf } from "@/lib/hunt";
import { useBackClose } from "@/lib/sheet-back";
import { Glyph } from "@/components/glyph";
import { GLYPH_NAMES } from "@/lib/glyph-names";
import { PART_GLYPH_NAME } from "@/lib/glyph-map";

// --- The art.

/** The back of the specimen cabinet: dark warm wood, so the glass and the tinted jars show. */
const CABINET = "linear-gradient(180deg, #4a3420 0%, #3a2818 100%)";
const PLANK = "linear-gradient(180deg, #8a5d35 0%, #6e4526 55%, #4f301a 100%)";

/** A glass jar: tinted liquid in the creature's color with its silhouette floating in it, a lid and a paper label. */
export function Jar({ creature, size = 76, empty = false }: { creature?: Creature; size?: number; empty?: boolean }) {
  const art = useCreatureArt(!empty && creature && !OUTLINES.has(creature.id) ? creature.id : null, "thumb");
  const color = creature?.color ?? "#7aa";
  const id = `jar-${creature?.id ?? "empty"}-${size}`;
  const outline = creature && OUTLINES.has(creature.id) ? `/hunt-outlines/${creature.id}.webp` : art;
  return (
    <svg viewBox="0 0 100 132" width={size} height={size * 1.32} aria-hidden>
      <defs>
        <clipPath id={`${id}-body`}>
          <rect x="13" y="25" width="74" height="100" rx="17" />
        </clipPath>
        <linearGradient id={`${id}-liquid`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.3" />
          <stop offset="1" stopColor={color} stopOpacity="0.55" />
        </linearGradient>
        <filter id={`${id}-ink`}>
          <feColorMatrix type="matrix" values="0 0 0 0 0.08  0 0 0 0 0.07  0 0 0 0 0.05  0 0 0 0.85 0" />
        </filter>
      </defs>
      {/* lid */}
      <rect x="22" y="5" width="56" height="15" rx="3" fill="#7d6a52" />
      <rect x="22" y="9" width="56" height="2" fill="#5e4f3c" />
      <rect x="22" y="14" width="56" height="2" fill="#5e4f3c" />
      {/* neck */}
      <rect x="26" y="19" width="48" height="8" fill="rgba(210,235,235,0.16)" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
      {/* body */}
      <rect x="13" y="25" width="74" height="100" rx="17" fill="rgba(210,235,235,0.12)" />
      {!empty ? (
        <g clipPath={`url(#${id}-body)`}>
          <rect x="0" y="48" width="100" height="90" fill="#eef3e6" opacity="0.55" />
          <rect x="0" y="48" width="100" height="90" fill={`url(#${id}-liquid)`} />
          <ellipse cx="50" cy="48" rx="40" ry="3" fill={color} opacity="0.5" />
          {outline ? (
            <image href={outline} x="22" y="44" width="56" height="66" preserveAspectRatio="xMidYMid meet" filter={`url(#${id}-ink)`} opacity="0.9" />
          ) : (
            creature && GLYPH_NAMES.has(PART_GLYPH_NAME[creature.body]) ? (
              <image href={`/hunt-glyphs/${PART_GLYPH_NAME[creature.body]}.webp`} x="24" y="50" width="52" height="56" preserveAspectRatio="xMidYMid meet" />
            ) : (
              <text x="50" y="92" textAnchor="middle" fontSize="30">
                {creature ? PART_GLYPH[creature.body] : ""}
              </text>
            )
          )}
          {/* bubbles */}
          <circle cx="70" cy="70" r="2" fill="rgba(255,255,255,0.35)" />
          <circle cx="66" cy="88" r="1.4" fill="rgba(255,255,255,0.3)" />
          <circle cx="32" cy="100" r="1.6" fill="rgba(255,255,255,0.25)" />
        </g>
      ) : (
        <text x="50" y="88" textAnchor="middle" fontSize="26" fill="rgba(255,255,255,0.18)" fontFamily="Georgia, serif">
          ?
        </text>
      )}
      <rect x="13" y="25" width="74" height="100" rx="17" fill="none" stroke="rgba(255,255,255,0.38)" strokeWidth="1.5" />
      {/* shine */}
      <rect x="20" y="34" width="6" height="74" rx="3" fill="rgba(255,255,255,0.22)" />
      {/* label */}
      {!empty ? <rect x="30" y="104" width="40" height="14" rx="1.5" fill="#efe3c4" opacity="0.92" /> : null}
    </svg>
  );
}

function Plank() {
  return (
    <div className="relative h-3.5 rounded-sm shadow-[0_6px_10px_rgba(0,0,0,0.5)]" style={{ background: PLANK }}>
      <span className="absolute top-full left-4 h-3 w-1.5 rounded-b bg-[#3b2414]" />
      <span className="absolute top-full right-4 h-3 w-1.5 rounded-b bg-[#3b2414]" />
    </div>
  );
}

// --- The screen.

export function ShelfScreen({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const shelf = useShelf();
  const [open, setOpen] = useState<{ c: Creature; kind: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 20_000);
    return () => window.clearInterval(t);
  }, []);
  const now = Date.now();
  const total = SHOWN_CREATURES.filter((c) => !c.sacred).length;
  const jars = (shelf?.relics ?? []).map((r) => ({ r, c: creatureById.get(r.kind.replace(/^lab:/, "")) })).filter((x): x is { r: Shelf["relics"][number]; c: Creature } => Boolean(x.c));
  // Four to a shelf, with empty jars filling out the last one (and at least one more shelf to fill).
  const PER = 4;
  const slots = Math.max(PER * 2, Math.ceil((jars.length + 1) / PER) * PER);
  const rows: ({ r: Shelf["relics"][number]; c: Creature } | null)[][] = [];
  for (let i = 0; i < slots; i += PER) rows.push(Array.from({ length: PER }, (_, j) => jars[i + j] ?? null));
  const worn = (shelf?.charms ?? []).filter((c) => c.worn);

  async function act(run: () => Promise<Shelf>, done?: string) {
    setNote(null);
    try {
      keep(await run());
      if (done) setNote(done);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn't work.");
    }
  }
  const wear = (id: string, on: boolean) => act(async () => (await import("@/lib/hunt")).wearCharm({ data: { id, on, lab: shelfLab() } }));

  return createPortal(
    <div role="dialog" aria-label="The Shelf" className="journal hollow-paper journal-screen fixed inset-0 z-[66] flex flex-col text-ink">
      <header className="safe-top flex shrink-0 items-center gap-2.5 px-3.5 pt-3.5 pb-2">
        <button type="button" aria-label="Close" onClick={onClose} className="screen-back">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-serif text-[24px] leading-tight font-semibold">The Shelf</h2>
          <p className="truncate text-[13px] text-muted">
            {jars.length} of {total} jars · specimens turn up now and then
          </p>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto px-4 pb-10">
        {note ? <p className="journal-note mt-2 px-3 py-2 text-sm">{note}</p> : null}
        <section className="mt-2">
          <h3 className="font-serif text-[18px] font-semibold">
            Charms <span className="font-sans text-[13px] font-normal text-muted">· wearing {worn.length} of {shelf?.slots ?? 1}</span>
          </h3>
          {shelf?.charms.length ? (
            <ul className="mt-2 grid gap-1.5">
              {shelf.charms.map((ch) => {
                const c = creatureById.get(ch.kind.replace(/^lab:/, ""));
                if (!c) return null;
                const w = charmWords(c);
                const ready = ch.readyAt <= now;
                return (
                  <li key={ch.id} className="journal-note flex items-center gap-3 p-2.5" style={ch.worn ? { borderColor: "#c08a2c", background: "#fbf1d8" } : undefined}>
                    <span className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: `${c.color}44` }} aria-hidden>
                      <Glyph name={PART_GLYPH_NAME[c.body]} emoji={PART_GLYPH[c.body]} size={34} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {c.name} charm{ch.kind.startsWith("lab:") ? " (lab)" : ""}
                      </span>
                      <span className="block text-xs text-muted">
                        {w.power}: {w.does} · {w.xp}
                      </span>
                    </span>
                    {!ready ? (
                      <span className="font-hand text-[15px] text-muted">{Math.max(1, Math.ceil((ch.readyAt - now) / 60_000))} min</span>
                    ) : ch.worn ? (
                      <button type="button" onClick={() => void wear(ch.id, false)} className="journal-tab h-9 px-3 text-xs font-semibold">
                        Take off
                      </button>
                    ) : (
                      <button type="button" onClick={() => void wear(ch.id, true)} className="journal-button h-9 px-3.5 text-xs font-semibold">
                        Wear
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">Make a charm from a specimen: tap a jar. Every charm boosts your XP while you wear it, and each has its own power.</p>
          )}
          <p className="mt-2 text-xs text-muted">More charm slots at level 8 and 16.</p>
        </section>
        <h3 className="mt-6 font-serif text-[18px] font-semibold">Specimen jars</h3>
        {!jars.length ? (
          <div className="journal-note mt-2 flex items-center gap-3 p-3" aria-label="No jars yet">
            <p className="min-w-0 flex-1 text-[13.5px] leading-snug">
              <b className="font-serif text-[16px]">No jars yet.</b> Now and then a catch leaves something behind (a hair tuft, a feather, a scale), and it goes in a jar here.
            </p>
            <button type="button" onClick={onClose} className="journal-button h-11 shrink-0 px-4 text-[13.5px] font-semibold">
              Head out
            </button>
          </div>
        ) : null}
        <section className="mt-2 grid gap-7 rounded-[14px] px-2.5 pt-4 pb-4 text-[#f3e9d2]" style={{ background: CABINET, boxShadow: "inset 0 0 0 5px #6b4a2a, inset 0 0 0 6px #2a1d10, inset 0 10px 18px rgba(0,0,0,.35), 0 3px 8px rgba(74,48,24,.25)" }} aria-label="Specimen cabinet">
          {rows.map((row, i) => (
            <div key={i}>
              <div className="grid grid-cols-4 items-end gap-1 px-1">
                {row.map((cell, j) =>
                  cell ? (
                    <button key={cell.r.kind} type="button" onClick={() => setOpen({ c: cell.c, kind: cell.r.kind })} aria-label={`${partName(cell.c)}${cell.r.n ? ` ×${cell.r.n}` : " (used up)"}`} className="relative flex flex-col items-center">
                      <Jar creature={cell.c} size={70} empty={cell.r.n === 0} />
                      {cell.r.n > 1 ? <span className="absolute top-1 right-1 rounded-full bg-[#e2b15a] px-1.5 text-[10px] font-bold text-[#2a2620]">×{cell.r.n}</span> : null}
                    </button>
                  ) : (
                    <span key={`e${j}`} className="flex flex-col items-center opacity-45">
                      <Jar size={70} empty />
                    </span>
                  ),
                )}
              </div>
              <Plank />
              <div className="mt-4 grid grid-cols-4 gap-1 px-1">
                {row.map((cell, j) => (
                  <span key={j} className="line-clamp-2 text-center text-[12px] leading-[14px] opacity-80">
                    {cell ? `${cell.c.name}${cell.r.kind.startsWith("lab:") ? " (lab)" : ""}` : ""}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </section>
      </div>
      {open ? (
        <JarSheet
          creature={open.c}
          relic={shelf?.relics.find((r) => r.kind === open.kind)}
          lab={open.kind.startsWith("lab:")}
          onClose={() => setOpen(null)}
          onMake={() =>
            void act(async () => {
              try {
                return await (await import("@/lib/hunt")).craftCharm({ data: { kind: open.kind } });
              } catch (err) {
                // No signal: it goes in the works on the phone; the server hears later (field-log.ts).
                const { noSignal, addNote } = await import("@/lib/field-log");
                if (!noSignal(err) || !shelf) throw err;
                const relic = shelf.relics.find((r) => r.kind === open.kind);
                if (!relic || relic.n < 1) throw new Error("You don't have that specimen.");
                const at = Date.now();
                await addNote({ kind: "craft", at, label: `Made a ${open.c.name} charm`, data: { kind: open.kind } });
                return {
                  ...shelf,
                  relics: shelf.relics.map((r) => (r.kind === open.kind ? { ...r, n: r.n - 1 } : r)),
                  charms: [...shelf.charms, { id: `pending-${at}`, kind: open.kind, readyAt: at + (open.kind.startsWith("lab:") ? 10_000 : buildTime(CHARM_MS)), worn: false }],
                };
              }
            }, open.kind.startsWith("lab:") ? `Making a lab ${open.c.name} charm: ready in a few seconds.` : `Making a ${open.c.name} charm: ready in ${Math.round(buildTime(CHARM_MS) / 60_000)} minutes.`).then(() => setOpen(null))
          }
        />
      ) : null}
    </div>,
    document.body,
  );
}

function JarSheet({ creature, relic, lab, onClose, onMake }: { creature: Creature; relic: Shelf["relics"][number] | undefined; lab: boolean; onClose: () => void; onMake: () => void }) {
  const swipe = useSwipeDown(onClose);
  useBackClose(onClose);
  const w = charmWords(creature);
  return createPortal(
    <div role="dialog" aria-label={partName(creature)} className="journal hollow-paper fixed inset-0 z-[67] grid place-items-end bg-black/60" onClick={onClose}>
      <div {...swipe} className="journal-screen w-full rounded-t-[26px] px-5 pt-2 pb-[calc(env(safe-area-inset-bottom)+24px)] text-ink" style={{ boxShadow: "0 -3px 0 #6b4a2a, 0 -5px 0 #4a3018, 0 -10px 24px rgba(74,48,24,.3)" }} onClick={(e) => e.stopPropagation()}>
        <SheetGrab onClose={onClose} />
        <div className="flex items-start gap-4">
          <span className="shrink-0 rounded-[12px] p-1.5" style={{ background: CABINET, boxShadow: "inset 0 0 0 3px #6b4a2a" }}>
            <Jar creature={creature} size={84} empty={!relic?.n} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-serif text-2xl leading-tight font-semibold">
              {partName(creature)}
              {lab ? " (lab)" : ""}
            </h3>
            <p className="mt-1 text-sm text-muted">
              {relic?.n ?? 0} in the jar · {relic?.found ?? 0} found in all
            </p>
          </div>
        </div>
        <div className="journal-note mt-4 p-3">
          <p className="font-hand text-[16px] leading-none text-muted">A charm from it</p>
          <p className="mt-1 text-[15px] font-medium">
            {w.power}: {w.does}
          </p>
          <p className="text-sm text-muted">And {w.xp} while you wear it.</p>
        </div>
        <button type="button" disabled={!relic?.n} onClick={onMake} className="journal-button mt-4 h-12 w-full text-[15px] font-semibold disabled:opacity-40">
          {relic?.n ? `Make a charm (${lab ? "a few seconds" : `${Math.round(buildTime(CHARM_MS) / 60_000)} min`})` : "None left in the jar"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
