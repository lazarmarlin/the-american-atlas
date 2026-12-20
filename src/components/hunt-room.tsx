/**
 * Your field station's room, isometric: the floor grid and two back walls (sized and colored by
 * your station look), your furniture where you put it, and your pets wandering about.
 *
 * Arrange: tap a piece (or drag it) and put it where it goes; turn it, or put it away. Things you
 * own that aren't out wait in the tray. Saved with arrangeRoom (pets.ts), which checks it all fits.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { RotateCw, Undo2 } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { RoomWindow, useOutside, type Quad } from "@/components/hunt-window";
import { DARK, FX, LIGHTS, SEATS, type Fx } from "@/lib/room-fx";
import { phaseAt } from "@/lib/room-life";
import { PetPortrait } from "@/components/hunt-station";
import { glyphSrc } from "@/lib/live-glyphs";
import { PETS, moodOf, isSmall, isSurface, SURFACE, surfaceUnder, FINISHES, TINTS, type Finish, type FinishKind, comfortX, COZY, decorById, DECOR, isChest, fitsFloor, fitsWall, footOf, layoutComfort, onWall, petLevel, placedIds, roomSize, type FloorItem, type Layout, type Pet, type Species, type WallItem } from "@/lib/station";

type Look = { floor: [string, string]; line: string; wallL: string; wallR: string; trim: string };
const LOOKS: Record<string, Look> = {
  tent: { floor: ["#5b4e36", "#544830"], line: "#3f3524", wallL: "#7d6c4a", wallR: "#8f7d58", trim: "#4a3e29" },
  cabin: { floor: ["#6b4a2c", "#634428"], line: "#45301c", wallL: "#5a3a22", wallR: "#6a4528", trim: "#3a2616" },
  airstream: { floor: ["#cfc8b8", "#2f2f2f"], line: "#1d1d1d", wallL: "#8d959e", wallR: "#a3abb3", trim: "#5d646b" },
  lookout: { floor: ["#77705f", "#6f6858"], line: "#4f4a3e", wallL: "#3f5162", wallR: "#4b6073", trim: "#2b3946" },
  // Luxury finishes (colors until their textures are painted).
  marble: { floor: ["#e7e3dc", "#d6d1c8"], line: "#b8b2a7", wallL: "#cfc9bf", wallR: "#ddd8cf", trim: "#9a948a" },
  "gold-parquet": { floor: ["#b98a2e", "#a3771f"], line: "#6e4f12", wallL: "#8a6a2a", wallR: "#9c7a33", trim: "#5a4210" },
  velvet: { floor: ["#5b1220", "#4c0e1a"], line: "#2e0810", wallL: "#6e1426", wallR: "#82182d", trim: "#c9a54a" },
  "gold-leaf": { floor: ["#c9a54a", "#b8943b"], line: "#7d6322", wallL: "#b8943b", wallR: "#d4b257", trim: "#6e561c" },
  lighthouse: { floor: ["#85827a", "#7c7972"], line: "#5d5b55", wallL: "#cbc6ba", wallR: "#d8d4ca", trim: "#8f8a7e" },
};
// A picture that came with the app, or a live one (live-glyphs.ts; null until it has arrived).
const glyphUrl = (name: string) => glyphSrc(name);
/** The floor and wall textures, once their art is in (floor-cabin, wall-cabin…). */
const texture = (kind: "floor" | "wall", station: string) => glyphUrl(`${kind}-${station}`);
/** A thing's picture: its slanted room art when there is some (iso-rocker), else its icon. */
/** Small things (a lamp, a radio) draw smaller than furniture. */
/** How big a piece stands in its tile(s), next to the rest: a hay bale is small, Bigfoot is tall. */
const SCALE: Record<string, number> = {
  "jackalope-mount": 0.8, "hay-bale": 0.7, "scratching-post": 0.65, perch: 0.7, "mile-marker": 0.75, "survey-buoy": 0.8,
  "fox-in-hat": 0.7, "legend-cast": 0.75, "gilded-cast": 0.75, driftwood: 0.8, terrarium: 0.8, "coffee-table": 0.85,
  "chest-wood": 0.75, "chest-strongbox": 0.7, "chest-trunk": 0.85, "camp-stove": 0.75, "fire-finder": 0.85, "dog-house": 0.9,
  icebox: 0.9, "spirit-table": 0.9, "specimen-shelf": 1.05, "antler-throne": 1.1, "lake-aquarium": 1.1,
  "grandfather-clock": 1.2, "grand-piano": 1.25, "bigfoot-statue": 1.35,
};
const scaleOf = (id: string) => (decorById.get(id)?.slot === "desk" ? 0.6 : (SCALE[id] ?? 1));
/** How much of its tiles' width a piece of furniture is drawn across: inside its footprint, with floor showing around it. */
const FURNITURE_FILL = 0.74;
/** Pets, against a floor tile's width: a cat is a good deal smaller than a stove. */
const petFill = (species: string) => Math.max(0.34, Math.min(0.62, 0.3 + (PETS[species as keyof typeof PETS]?.tall ?? 0.3) * 0.45));
const artOf = (id: string) => (onWall(id) ? glyphUrl(`wall-${id}`) : glyphUrl(`iso-${id}`)) ?? glyphUrl(`decor-${id}`);

type Sel = { id: string } | null;

export function IsoRoom({
  layout,
  station,
  owned = [],
  pets = [],
  editable = false,
  onSave,
  onPet,
  onChest,
  finish,
  finishes = [],
  onBuyFinish,
  squawk,
  onPeek,
  tall = false,
  uses,
  onUse,
}: {
  layout: Layout;
  station: string;
  owned?: string[];
  pets?: Pet[];
  editable?: boolean;
  /** Save the arrangement; resolves to an error message, or null. */
  onSave?: (layout: Layout) => Promise<string | null>;
  /** Tapping a pet opens its page (your own room); without it, a name tag shows. */
  onPet?: (pet: Pet) => void;
  /** Tapping a chest opens it (your own room). */
  onChest?: (id: string) => void;
  /** Walls and floor (and tints); the finishes you can use ("floor:cabin"); buying one. */
  finish?: Finish;
  finishes?: string[];
  onBuyFinish?: (kind: FinishKind, id: string) => Promise<string | null>;
  /** What a parrot in the room keeps saying (your latest hoax, in your own room). */
  squawk?: string | null;
  /** Your own room: the window shows what's outside, and tapping what peeks in photographs it. */
  onPeek?: (slot: number, kind: string) => void;
  /** Portrait (Hollow Creek's station): walls nearly twice as tall, hangings kept their size and lifted to mid-wall. */
  tall?: boolean;
  /** Pieces that do something when tapped (your own room): id → what it opens ("Squatchslist and the shops"). */
  uses?: Record<string, string>;
  onUse?: (id: string) => void;
}) {
  const size = roomSize(station);
  const look = LOOKS[station] ?? LOOKS.tent!;
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The time of day and the weather outside: the room darkens at night, lit by its lamps and fire.
  const outside = useOutside();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Layout>(layout);
  const baseFinish: Finish = finish ?? { floor: station, wall: station, floorTint: "none", wallTint: "none" };
  const [draftFinish, setDraftFinish] = useState<Finish>(baseFinish);
  const [finishTab, setFinishTab] = useState<FinishKind | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(layout);
  }, [layout, editing]);
  const finishKey = JSON.stringify(baseFinish);
  useEffect(() => {
    if (!editing) setDraftFinish(JSON.parse(finishKey) as Finish);
  }, [finishKey, editing]);
  const shown = editing ? draft : layout;
  const purposeOf = (id: string) => (onUse && uses?.[id]) || null;
  const shownFinish = editing ? draftFinish : baseFinish;

  // Geometry: tiles twice as wide as tall, the back corner at the top.
  const tw = Math.min(110, (width * 2) / (size.w + size.d));
  const th = tw / 2;
  // Hangings (pictures, the window) are sized to the classic wall; a tall wall lifts them to its middle.
  const hangH = tw * 1.35;
  const wallH = tall ? tw * 2.5 : hangH;
  const lift = (wallH - hangH) * 0.5;
  const ox = (size.d * tw) / 2;
  const oy = wallH + 6;
  const iso = (x: number, y: number): [number, number] => [ox + ((x - y) * tw) / 2, oy + ((x + y) * th) / 2];
  const height = oy + ((size.w + size.d) * th) / 2 + 8;
  const pt = (p: [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const tileAt = (sx: number, sy: number) => {
    const u = (sx - ox) / (tw / 2);
    const v = (sy - oy) / (th / 2);
    return { x: Math.floor((u + v) / 2), y: Math.floor((v - u) / 2) };
  };

  // --- Arranging

  const stored = DECOR.filter((d) => owned.includes(d.id) && !placedIds(shown).includes(d.id));
  const selFloor = sel ? shown.floor.find((f) => f.id === sel.id) : undefined;
  const selWall = sel ? shown.wall.find((w) => w.id === sel.id) : undefined;
  const selIsWall = sel ? onWall(sel.id) : false;

  const putFloor = (item: FloorItem) => {
    const f = footOf(item.id, item.rot);
    const clamped = { ...item, x: Math.max(0, Math.min(size.w - f.w, item.x)), y: Math.max(0, Math.min(size.d - f.d, item.y)) };
    if (!fitsFloor(draft, clamped, size)) {
      setNote("Something's in the way there.");
      return false;
    }
    setDraft((d) => {
      const was = d.floor.find((o) => o.id === item.id);
      let floor = [...d.floor.filter((o) => o.id !== item.id), clamped];
      // Moving a table: what's on it comes along (where it still fits).
      if (was && isSurface(item.id) && (was.x !== clamped.x || was.y !== clamped.y || was.rot !== clamped.rot)) {
        const dx = clamped.x - was.x;
        const dy = clamped.y - was.y;
        for (const o of d.floor.filter((o) => surfaceUnder(d, o)?.id === item.id)) {
          const moved = { ...o, x: o.x + dx, y: o.y + dy };
          const next = { ...d, floor: floor.filter((x) => x.id !== o.id) };
          if (fitsFloor(next, moved, size)) floor = [...next.floor, moved];
        }
      }
      return { ...d, floor };
    });
    setNote(null);
    return true;
  };
  const putWall = (item: WallItem) => {
    if (!fitsWall(draft, item, size)) {
      setNote("Something's already hanging there.");
      return;
    }
    setDraft((d) => ({ ...d, wall: [...d.wall.filter((o) => o.id !== item.id), item] }));
    setNote(null);
  };
  const putAway = (id: string) => {
    setDraft((d) => ({ floor: d.floor.filter((f) => f.id !== id), wall: d.wall.filter((w) => w.id !== id) }));
    setSel(null);
  };
  const turn = () => {
    if (!selFloor) return;
    // Turned: it faces the other wall (drawn mirrored), and a long piece takes its tiles the other way.
    if (!putFloor({ ...selFloor, rot: selFloor.rot ? 0 : 1 })) setNote("No room to turn it there.");
  };
  const tapTile = (x: number, y: number) => {
    if (!editing || !sel || selIsWall) return;
    putFloor({ id: sel.id, x, y, rot: selFloor?.rot ?? 0 });
  };
  const save = async () => {
    if (!onSave) return;
    setSaving(true);
    const err = await onSave({ ...draft, finish: draftFinish } as Layout & { finish: Finish });
    setSaving(false);
    if (err) setNote(err);
    else {
      setEditing(false);
      setSel(null);
      setNote(null);
    }
  };

  // Dragging a floor piece: it follows your finger, tile by tile, and lands where you let go.
  const drag = useRef<{ id: string; moved: boolean } | null>(null);
  const [ghost, setGhost] = useState<FloorItem | null>(null);
  const local = (e: ReactPointerEvent) => {
    const r = host.current!.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  };
  const onItemDown = (e: ReactPointerEvent, id: string) => {
    if (!editing) return;
    e.stopPropagation();
    setSel({ id });
    if (onWall(id)) return;
    try {
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* no live pointer (a synthetic event): dragging still works without capture */
    }
    drag.current = { id, moved: false };
  };
  const onItemMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const item = draft.floor.find((f) => f.id === d.id);
    if (!item) return;
    const { sx, sy } = local(e);
    const f = footOf(item.id, item.rot);
    let t = tileAt(sx, sy + (th * (f.w + f.d)) / 4);
    // A small thing held up over a table: aim for the tabletop under your finger.
    if (isSmall(item.id)) {
      for (const o of draft.floor.filter((o) => isSurface(o.id) && o.id !== item.id)) {
        const up = tileAt(sx, sy + SURFACE[o.id]! * tw + th / 2);
        const of = footOf(o.id, o.rot);
        if (up.x >= o.x && up.x < o.x + of.w && up.y >= o.y && up.y < o.y + of.d) t = up;
      }
    }
    const x = Math.max(0, Math.min(size.w - f.w, t.x - Math.floor((f.w - 1) / 2)));
    const y = Math.max(0, Math.min(size.d - f.d, t.y - Math.floor((f.d - 1) / 2)));
    if (x !== item.x || y !== item.y) d.moved = true;
    setGhost({ ...item, x, y });
  };
  const onItemUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved && ghost) putFloor(ghost);
    setGhost(null);
  };

  // --- Pets: they wander between open tiles, now and then settling on the rug.

  const standing = useMemo(() => {
    const set = new Set<string>();
    for (const f of shown.floor) {
      const fp = footOf(f.id, f.rot);
      if (fp.flat || COZY.has(f.id)) continue;
      for (let i = 0; i < fp.w; i++) for (let j = 0; j < fp.d; j++) set.add(`${f.x + i},${f.y + j}`);
    }
    return set;
  }, [shown]);
  const cozy = useMemo(() => {
    const set = new Set<string>();
    for (const f of shown.floor) {
      const fp = footOf(f.id, f.rot);
      if (!COZY.has(f.id)) continue;
      for (let i = 0; i < fp.w; i++) for (let j = 0; j < fp.d; j++) set.add(`${f.x + i},${f.y + j}`);
    }
    return set;
  }, [shown]);
  const home = pets.filter((p) => !p.listed).slice(0, 6);
  const [spots, setSpots] = useState<Record<string, { x: number; y: number; flip: boolean; seat?: string }>>({});
  const [petTap, setPetTap] = useState<string | null>(null);
  useEffect(() => {
    const open: { x: number; y: number }[] = [];
    for (let x = 0; x < size.w; x++) for (let y = 0; y < size.d; y++) if (!standing.has(`${x},${y}`)) open.push({ x, y });
    if (!open.length) return;
    const step = () =>
      setSpots((prev) => {
        const next = { ...prev };
        const taken = new Set<string>();
        const seated = new Set(Object.entries(prev).filter(([id, sp]) => sp.seat && home.some((h) => h.id === id)).map(([, sp]) => sp.seat!));
        for (const p of home) {
          const was = prev[p.id];
          // Up on the furniture: a cat on the bookshelf, a dog in its house, a bird on its perch.
          // Once settled there it stays a while.
          if (was?.seat && shown.floor.some((f) => f.id === was.seat) && Math.random() < 0.72) continue;
          if (was?.seat) seated.delete(was.seat);
          const seats = shown.floor.filter((f) => SEATS[f.id]?.who.includes(p.species as Species) && !seated.has(f.id) && !surfaceUnder(shown, f));
          if (seats.length && Math.random() < (p.species === "parrot" ? 0.5 : 0.4)) {
            const f = seats[Math.floor(Math.random() * seats.length)]!;
            seated.add(f.id);
            next[p.id] = { x: f.x, y: f.y, flip: Math.random() < 0.5, seat: f.id };
            continue;
          }
          // A parrot flies: anywhere, over the furniture too, and it rarely sits still.
          if (p.species === "parrot") {
            const all: { x: number; y: number }[] = [];
            for (let x = 0; x < size.w; x++) for (let y = 0; y < size.d; y++) all.push({ x, y });
            if (was && !was.seat && Math.random() < 0.25) continue;
            const to = all[Math.floor(Math.random() * all.length)]!;
            next[p.id] = { ...to, flip: was ? to.x - to.y < was.x - was.y : Math.random() < 0.5 };
            continue;
          }
          // Mostly stay put; sometimes wander, and the rug is a favorite.
          if (was && !was.seat && !standing.has(`${was.x},${was.y}`) && Math.random() < 0.55) {
            taken.add(`${was.x},${was.y}`);
            continue;
          }
          const free = open.filter((o) => !taken.has(`${o.x},${o.y}`));
          const rugs = free.filter((o) => cozy.has(`${o.x},${o.y}`));
          // Its own furniture (a cat's scratching post, a dog's house) is where it most likes to be.
          const own = free.filter((o) => shown.floor.some((f) => f.x === o.x && f.y === o.y && decorById.get(f.id)?.pets?.includes(p.species)));
          const roll = Math.random();
          const from = own.length && roll < 0.45 ? own : rugs.length && roll < 0.7 ? rugs : free;
          const to = from[Math.floor(Math.random() * from.length)] ?? free[0]!;
          taken.add(`${to.x},${to.y}`);
          const flip = was ? to.x - to.y < was.x - was.y : Math.random() < 0.5;
          next[p.id] = { ...to, flip };
        }
        return next;
      });
    step();
    const t = window.setInterval(step, 3800);
    return () => window.clearInterval(t);
    // home's ids are what matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home.map((p) => p.id).join(","), standing, cozy, size.w, size.d]);

  // A parrot squawks now and then: a few seconds every dozen or so.
  const [squawkOn, setSquawkOn] = useState(false);
  const hasParrot = home.some((p) => p.species === "parrot");
  useEffect(() => {
    if (!hasParrot) return;
    let off = 0;
    const t = window.setInterval(() => {
      setSquawkOn(true);
      off = window.setTimeout(() => setSquawkOn(false), 3200);
    }, 11_000);
    const first = window.setTimeout(() => {
      setSquawkOn(true);
      off = window.setTimeout(() => setSquawkOn(false), 3200);
    }, 1500);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(first);
      window.clearTimeout(off);
    };
  }, [hasParrot]);

  // --- Drawing

  const floorTex = texture("floor", shownFinish.floor);
  const wallTex = texture("wall", shownFinish.wall);
  const floorTint = TINTS.find((t) => t.id === shownFinish.floorTint && t.id !== "none")?.color;
  const wallTint = TINTS.find((t) => t.id === shownFinish.wallTint && t.id !== "none")?.color;
  const floorLook = LOOKS[shownFinish.floor] ?? look;
  const wallLook = LOOKS[shownFinish.wall] ?? look;
  const tiles: React.ReactElement[] = [];
  // While arranging: which tiles have furniture on them (so you can see what's free).
  const taken = new Set<string>();
  if (editing)
    for (const f of shown.floor) {
      const fp = footOf(f.id, f.rot);
      if (fp.flat || f.id === ghost?.id || f.id === sel?.id || surfaceUnder(shown, f)) continue;
      for (let dx = 0; dx < fp.w; dx++) for (let dy = 0; dy < fp.d; dy++) taken.add(`${f.x + dx},${f.y + dy}`);
    }
  for (let x = 0; x < size.w; x++)
    for (let y = 0; y < size.d; y++) {
      const ghostOn = ghost && x >= ghost.x && y >= ghost.y && x < ghost.x + footOf(ghost.id, ghost.rot).w && y < ghost.y + footOf(ghost.id, ghost.rot).d;
      const selOn = !ghost && selFloor && x >= selFloor.x && y >= selFloor.y && x < selFloor.x + footOf(selFloor.id, selFloor.rot).w && y < selFloor.y + footOf(selFloor.id, selFloor.rot).d;
      tiles.push(
        <polygon
          key={`${x},${y}`}
          points={[iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1)].map(pt).join(" ")}
          fill={ghostOn ? (ghost && fitsFloor(draft, ghost, size) ? "#7fb26a99" : "#c2553f99") : selOn ? "#e2b15a77" : editing && taken.has(`${x},${y}`) ? "rgba(42,30,18,.28)" : editing && floorTex ? "rgba(248,242,227,.10)" : floorTex ? "transparent" : floorLook.floor[(x + y) % 2]}
          stroke={editing ? "#f8f2e3" : look.line}
          strokeWidth={editing ? 1 : 0.5}
          strokeDasharray={editing ? "3 3" : undefined}
          strokeOpacity={editing ? 0.55 : 0.35}
          onClick={() => tapTile(x, y)}
          style={editing && sel && !selIsWall ? { cursor: "pointer" } : undefined}
        />,
      );
    }
  const corner = iso(0, 0);
  const right = iso(size.w, 0);
  const left = iso(0, size.d);
  const up = (p: [number, number], h: number): [number, number] => [p[0], p[1] - h];
  // A wall slot's picture: a quad on the wall plane (unit square → slot).
  const wallMatrix = (w: WallItem) => {
    const inset = 0.14;
    const h = hangH * 0.48;
    if (w.wall === "r") {
      const [x0, y0] = iso(w.at + inset, 0);
      const ux = (tw / 2) * (1 - 2 * inset);
      const uy = (th / 2) * (1 - 2 * inset);
      return `matrix(${ux} ${uy} 0 ${h} ${x0} ${y0 - hangH * 0.72 - lift})`;
    }
    const [x0, y0] = iso(0, w.at + inset);
    const ux = -(tw / 2) * (1 - 2 * inset);
    const uy = (th / 2) * (1 - 2 * inset);
    return `matrix(${ux} ${uy} 0 ${h} ${x0} ${y0 - hangH * 0.72 - lift})`;
  };
  // The window (your own room): the first free wall spot from the far left; it moves if you hang something there.
  const windowAt = (() => {
    if (!onPeek) return null;
    const free = (wall: "l" | "r", at: number) => !shown.wall.some((w) => w.wall === wall && w.at === at);
    for (let at = size.d - 1; at >= 0; at--) if (free("l", at)) return { wall: "l" as const, at };
    for (let at = size.w - 1; at >= 0; at--) if (free("r", at)) return { wall: "r" as const, at };
    return null;
  })();
  const windowQuad = (w: { wall: "l" | "r"; at: number }): Quad => {
    const inset = 0.08;
    const h = hangH * 0.62;
    const [x0, y0] = w.wall === "r" ? iso(w.at + inset, 0) : iso(0, w.at + inset);
    const ux = (w.wall === "r" ? 1 : -1) * (tw / 2) * (1 - 2 * inset);
    const uy = (th / 2) * (1 - 2 * inset);
    return [ux, uy, 0, h, x0, y0 - hangH * 0.84 - lift];
  };
  const slotCenter = (wall: "l" | "r", at: number): [number, number] => {
    const p = wall === "r" ? iso(at + 0.5, 0) : iso(0, at + 0.5);
    return [p[0], p[1] - hangH * 0.48 - lift];
  };

  const sprites: { key: string; z: number; el: React.ReactElement }[] = [];
  /** Where a floor piece is drawn: its picture's box, where its feet are, and its depth. */
  const pieceBox = (f: FloorItem) => {
    const fp = footOf(f.id, f.rot);
    const table = surfaceUnder(shown, f);
    const [cx, cy0] = iso(f.x + fp.w / 2, f.y + fp.d / 2);
    const cy = cy0 - (table ? SURFACE[table.id]! * tw : 0);
    const w = ((fp.w + fp.d) / 2) * tw * FURNITURE_FILL * scaleOf(f.id);
    const feetY = cy + ((th * (fp.w + fp.d)) / 4) * (table ? 0.2 : 0.62);
    return { left: cx - w / 2, top: feetY - w * 0.98, w, feetY, z: (f.x + fp.w + f.y + fp.d) * 10 };
  };
  // While a table's dragged, what's on it rides along.
  const riding = ghost && isSurface(ghost.id) ? shown.floor.find((o) => o.id === ghost.id) : null;
  for (const f of shown.floor) {
    const fp = footOf(f.id, f.rot);
    if (fp.flat) continue;
    const onIt = riding && surfaceUnder(shown, f)?.id === riding.id;
    const at = ghost?.id === f.id ? ghost : onIt ? { ...f, x: f.x + ghost!.x - riding!.x, y: f.y + ghost!.y - riding!.y } : f;
    // On a table: drawn up at its top, in front of it.
    const table = surfaceUnder(ghost?.id === f.id ? { ...shown, floor: shown.floor.filter((o) => o.id !== f.id) } : shown, at);
    const tableAt = table && riding?.id === table.id ? ghost! : table;
    const lift = table ? SURFACE[table.id]! * tw : 0;
    const [cx, cy0] = iso(at.x + fp.w / 2, at.y + fp.d / 2);
    const cy = cy0 - lift;
    const w = ((fp.w + fp.d) / 2) * tw * FURNITURE_FILL * scaleOf(f.id);
    // Its feet sit a little inside the front of its tiles (on a table, at the table's middle).
    const feetY = cy + ((th * (fp.w + fp.d)) / 4) * (table ? 0.2 : 0.62);
    const art = artOf(f.id);
    const d = decorById.get(f.id)!;
    const chosen = sel?.id === f.id;
    sprites.push({
      key: f.id,
      z: Math.max((at.x + fp.w + at.y + fp.d) * 10, tableAt ? (tableAt.x + footOf(tableAt.id, tableAt.rot).w + tableAt.y + footOf(tableAt.id, tableAt.rot).d) * 10 + 1 : 0),
      el: (
        <button
          type="button"
          data-own-sound=""
          aria-label={purposeOf(f.id) ? `${d.name}: ${purposeOf(f.id)}` : d.name}
          onClick={() => {
            if (editing) return;
            // Every piece makes its sound; some open something too.
            void import("@/lib/sfx").then((m) => m.pieceSound(f.id));
            if (purposeOf(f.id)) onUse!(f.id);
            else if (onChest && isChest(f.id)) onChest(f.id);
          }}
          onPointerDown={(e) => onItemDown(e, f.id)}
          onPointerMove={onItemMove}
          onPointerUp={onItemUp}
          onPointerCancel={onItemUp}
          className={"absolute touch-none select-none " + (editing ? "cursor-grab" : "cursor-pointer")}
          style={{ left: cx - w / 2, top: feetY - w * 0.98, width: w, height: w, opacity: ghost?.id === f.id ? 0.8 : 1, transform: at.rot ? "scaleX(-1)" : undefined, filter: chosen ? "drop-shadow(0 0 3px #e2b15a) drop-shadow(0 0 1px #e2b15a)" : "drop-shadow(0 2px 1px rgba(42,30,18,0.35))" }}
        >
          {/* Where it stands: a soft shadow on the floor under it. */}
          {table ? null : <span aria-hidden className="absolute bottom-[1%] left-[12%] h-[16%] w-[76%] rounded-[50%]" style={{ background: "radial-gradient(closest-side, rgba(30,20,10,.38), rgba(30,20,10,0))" }} />}
          {art ? <img src={art} alt="" draggable={false} className={"relative h-full w-full object-contain object-bottom" + (!editing && FX[f.id]?.some((x) => x.kind === "rock") ? " rfx-rock" : "")} style={{ filter: "brightness(1.22) contrast(1.04)" }} /> : <span className="grid h-full w-full place-items-end justify-center pb-1" style={{ fontSize: w * 0.6 }}>{d.emoji}</span>}
          {!editing && art && FX[f.id] ? <PieceFx fx={FX[f.id]!} w={w} /> : null}
        </button>
      ),
    });
  }
  for (const p of home) {
    const s = spots[p.id];
    if (!s) continue;
    // Sitting on a piece of furniture (if it's still there), else on the floor or in the air.
    const seatOn = s.seat && !editing ? shown.floor.find((f) => f.id === s.seat) : undefined;
    const seat = seatOn ? SEATS[seatOn.id] : undefined;
    const flier = p.species === "parrot" && !seat;
    const w = tw * (p.species === "parrot" ? 0.42 : petFill(p.species)) * (seat?.inside ? 0.85 : 1);
    let cx: number;
    let cy: number;
    let z: number;
    if (seatOn && seat) {
      const b = pieceBox(seatOn);
      const sx = seat.x ?? 0.5;
      cx = b.left + (seatOn.rot ? 1 - sx : sx) * b.w;
      // The pet's feet on the seat (its picture's bottom sits a little below its feet).
      cy = b.feetY - seat.lift * b.w * 0.98 - th * 0.22;
      z = b.z + 2;
    } else {
      const [x0, y0] = iso(s.x + 0.5, s.y + 0.5);
      cx = x0;
      // Up in the air, above whatever's below.
      cy = flier ? y0 - tw * 0.7 : y0;
      z = flier ? 10_000 : (s.x + s.y + 2) * 10 + 5;
    }
    const resting = !flier && (seat ? Boolean(seat.nap) : cozy.has(`${s.x},${s.y}`));
    sprites.push({
      key: `pet-${p.id}`,
      z,
      el: (
        <button
          type="button"
          aria-label={`${p.name}, level ${petLevel(p.xp)}`}
          onClick={() => (onPet ? onPet(p) : setPetTap(petTap === p.id ? null : p.id))}
          className={"absolute select-none " + (editing ? "pointer-events-none opacity-60" : "")}
          style={{ left: cx - w / 2, top: cy + th * 0.22 - w, width: w, height: w, transition: "left 1.6s ease-in-out, top 1.6s ease-in-out" }}
        >
          {flier ? null : <span aria-hidden className="absolute bottom-[-2%] left-[10%] h-[20%] w-[80%] rounded-[50%]" style={{ background: "radial-gradient(closest-side, rgba(30,20,10,.4), rgba(30,20,10,0))" }} />}
          <span className="relative block" style={{ transform: s.flip ? "scaleX(-1)" : undefined, filter: flier ? "drop-shadow(0 14px 4px rgba(0,0,0,0.3))" : "drop-shadow(0 1px 1px rgba(42,30,18,0.4))", animation: flier ? "parrot-bob 1.4s ease-in-out infinite" : undefined }}>
            {/* The parrot: wings out in flight, its trench coat on while it tells your story. */}
            {flier ? <Glyph name={squawkOn ? "pet-parrot-hoax" : "pet-parrot-fly"} emoji="🦜" size={w} /> : <PetPortrait pet={p} size={w} />}
          </span>
          {flier && squawkOn ? (
            <span role="status" className="absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 rounded-xl bg-white px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-black shadow">
              {squawk ? `Real ${squawk}! Real ${squawk}! Squawk!` : "Squawk! Pretty bird!"}
            </span>
          ) : null}
          {resting ? <span className="absolute -top-1 right-0 text-[12px] text-white/80">z</span> : null}
          {/* Its mood, at a glance: hearts when devoted, a scowl when sulking. */}
          {!flier && moodOf(p.bond).id === "devoted" ? <span className="absolute -top-1 left-0 text-[12px]" aria-hidden>❤️</span> : null}
          {!flier && moodOf(p.bond).id === "sulking" ? <span className="absolute -top-1 left-0 text-[12px]" aria-hidden>💢</span> : null}
          {petTap === p.id ? (
            <span className="absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 rounded-full bg-ink px-2 py-0.5 text-[12px] whitespace-nowrap text-bg">
              {p.name} · Lv {petLevel(p.xp)}
              {p.active ? " · comes hunting" : ""}
            </span>
          ) : null}
        </button>
      ),
    });
  }
  sprites.sort((a, b) => a.z - b.z);

  // --- Light: dark after sundown (dimmer at dusk and dawn), with pools of light around the lamps,
  // the fire, the screen and the jukebox, and a little light from the window.
  const phase = phaseAt(outside.hour);
  const gray = outside.sky && outside.sky.kind !== "clear" && outside.sky.kind !== "cloud";
  const dark = DARK[phase] ?? DARK.day!;
  const darkA = Math.min(0.75, dark.a + (gray && phase !== "night" ? 0.12 : 0));
  const pools: { x: number; y: number; r: number; color: string; fire: boolean }[] = [];
  for (const f of shown.floor) {
    const L = LIGHTS[f.id];
    if (!L) continue;
    const b = pieceBox(f);
    pools.push({ x: b.left + (f.rot ? 1 - L.x : L.x) * b.w, y: b.top + L.y * b.w, r: L.reach * tw, color: L.color, fire: f.id === "fireplace" || f.id === "woodstove" });
  }
  for (const w of shown.wall) {
    const L = LIGHTS[w.id];
    if (!L) continue;
    const [x, y] = slotCenter(w.wall, w.at);
    pools.push({ x, y, r: L.reach * tw, color: L.color, fire: false });
  }
  if (windowAt && phase !== "day") {
    const [x, y] = slotCenter(windowAt.wall, windowAt.at);
    pools.push({ x, y: y + hangH * 0.3, r: tw * (phase === "night" ? 1.3 : 2), color: phase === "night" ? "120,150,230" : "255,170,110", fire: false });
  }
  const outline = [up(left, wallH), up(corner, wallH), up(right, wallH), right, iso(size.w, size.d), left].map(([x, y]) => `${x.toFixed(0)}px ${y.toFixed(0)}px`).join(", ");
  const roomLight =
    darkA > 0 && !editing ? (
      <>
        <div
          aria-hidden
          data-testid="room-dark"
          className="pointer-events-none absolute inset-0"
          style={{
            clipPath: `polygon(${outline})`,
            mixBlendMode: "multiply",
            background: [...pools.map((p) => `radial-gradient(circle at ${p.x.toFixed(0)}px ${p.y.toFixed(0)}px, rgba(255,255,255,0.95) 0, rgba(255,255,255,0.5) ${(p.r * 0.45).toFixed(0)}px, rgba(255,255,255,0) ${p.r.toFixed(0)}px)`), `rgba(${dark.tint},${darkA})`].join(", "),
          }}
        />
        {pools.length ? (
          <div
            aria-hidden
            className={"pointer-events-none absolute inset-0" + (pools.some((p) => p.fire) ? " room-glow" : "")}
            style={{
              clipPath: `polygon(${outline})`,
              mixBlendMode: "screen",
              background: pools.map((p) => `radial-gradient(circle at ${p.x.toFixed(0)}px ${p.y.toFixed(0)}px, rgba(${p.color},${(0.5 * darkA + 0.05).toFixed(2)}) 0, rgba(${p.color},0) ${(p.r * 0.85).toFixed(0)}px)`).join(", "),
            }}
          />
        ) : null}
      </>
    ) : null;

  // --- Sound: the fire, the clock, the aquarium and rain on the roof, while you're in the room.
  const hears = { fire: shown.floor.some((f) => f.id === "fireplace" || f.id === "woodstove"), clock: shown.floor.some((f) => f.id === "grandfather-clock"), bubbles: shown.floor.some((f) => f.id === "lake-aquarium"), rain: ["rain", "storm"].includes(outside.sky?.kind ?? "") };
  const hearsKey = onPeek && !editing ? JSON.stringify(hears) : "";
  useEffect(() => {
    if (!hearsKey) return;
    let stop = () => {};
    void import("@/lib/sfx").then((m) => {
      m.startRoomAmbience(JSON.parse(hearsKey) as typeof hears);
      stop = m.stopRoomAmbience;
    });
    return () => stop();
  }, [hearsKey]);

  const comfort = layoutComfort(shown);
  return (
    <div className="min-w-0 rounded-card border border-line bg-surface p-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">The room</p>
        <p className="text-xs text-muted">
          Comfort {comfort} · pet boost ×{comfortX(comfort).toFixed(2)}
        </p>
      </div>
      <div ref={host} className="relative mt-2 w-full overflow-hidden" style={{ height }} aria-label={`Your room: ${placedIds(shown).length} things out${home.length ? `, ${home.length} pet${home.length > 1 ? "s" : ""}` : ""}`}>
        <svg width={width} height={height} className="absolute inset-0" aria-hidden={!editing && !onUse}>
          <defs>
            {/* Textures laid on the slant: one floor texture per 2×2 tiles, one wall texture per tile across. */}
            {floorTex ? (
              <pattern id={`floor-${shownFinish.floor}`} patternUnits="userSpaceOnUse" width={2} height={2} patternTransform={`matrix(${tw / 2} ${th / 2} ${-tw / 2} ${th / 2} ${corner[0]} ${corner[1]})`}>
                <image href={floorTex} width={2} height={2} preserveAspectRatio="none" />
              </pattern>
            ) : null}
            {wallTex ? (
              <>
                <pattern id={`wallr-${shownFinish.wall}`} patternUnits="userSpaceOnUse" width={1} height={1} patternTransform={`matrix(${tw / 2} ${th / 2} 0 ${hangH} ${corner[0]} ${corner[1] - wallH})`}>
                  <image href={wallTex} width={1} height={1} preserveAspectRatio="none" />
                </pattern>
                <pattern id={`walll-${shownFinish.wall}`} patternUnits="userSpaceOnUse" width={1} height={1} patternTransform={`matrix(${-tw / 2} ${th / 2} 0 ${hangH} ${corner[0]} ${corner[1] - wallH})`}>
                  <image href={wallTex} width={1} height={1} preserveAspectRatio="none" />
                </pattern>
              </>
            ) : null}
          </defs>
          {/* The back walls */}
          <polygon points={[corner, left, up(left, wallH), up(corner, wallH)].map(pt).join(" ")} fill={wallTex ? `url(#walll-${shownFinish.wall})` : wallLook.wallL} />
          <polygon points={[corner, right, up(right, wallH), up(corner, wallH)].map(pt).join(" ")} fill={wallTex ? `url(#wallr-${shownFinish.wall})` : wallLook.wallR} />
          {/* A tint: a color wash over the walls */}
          {wallTint ? <polygon points={[left, corner, right, up(right, wallH), up(corner, wallH), up(left, wallH)].map(pt).join(" ")} fill={wallTint} opacity="0.55" style={{ mixBlendMode: "color" }} /> : null}
          {/* Lamplight: the left wall in a little shadow, the room a touch dimmer than the page's art. */}
          {wallTex ? <polygon points={[corner, left, up(left, wallH), up(corner, wallH)].map(pt).join(" ")} fill="#1a120a" opacity="0.38" /> : null}
          {wallTex ? <polygon points={[corner, right, up(right, wallH), up(corner, wallH)].map(pt).join(" ")} fill="#1a120a" opacity="0.2" /> : null}
          <polyline points={[up(left, wallH), up(corner, wallH), up(right, wallH)].map(pt).join(" ")} fill="none" stroke={look.trim} strokeWidth="3" />
          <line x1={corner[0]} y1={corner[1]} x2={corner[0]} y2={corner[1] - wallH} stroke={look.trim} strokeWidth="2" opacity="0.7" />
          {windowAt ? <RoomWindow m={windowQuad(windowAt)} uid={`${station}-${windowAt.wall}${windowAt.at}`} trim={look.trim} onPeek={editing ? undefined : onPeek} /> : null}
          {/* Things on the walls */}
          {shown.wall.map((w) => {
            const art = artOf(w.id);
            const d = decorById.get(w.id)!;
            const [cx, cy] = slotCenter(w.wall, w.at);
            return (
              <g
                key={w.id}
                role={!editing && purposeOf(w.id) ? "button" : undefined}
                aria-label={!editing && purposeOf(w.id) ? `${d.name}: ${purposeOf(w.id)}` : undefined}
                tabIndex={!editing && purposeOf(w.id) ? 0 : undefined}
                onClick={() => {
                  if (editing) return;
                  void import("@/lib/sfx").then((m) => m.pieceSound(w.id));
                  if (purposeOf(w.id)) onUse!(w.id);
                }}
                onKeyDown={(e) => !editing && purposeOf(w.id) && (e.key === "Enter" || e.key === " ") && onUse!(w.id)}
                onPointerDown={(e) => {
                  if (!editing) return;
                  e.stopPropagation();
                  setSel({ id: w.id });
                }} style={{ cursor: "pointer", pointerEvents: "auto" }}>
                {art ? (
                  <image href={art} width="1" height="1" preserveAspectRatio="xMidYMid meet" transform={wallMatrix(w)} style={{ filter: "brightness(1.35)" }} />
                ) : (
                  <text x={cx} y={cy + tw * 0.12} fontSize={tw * 0.36} textAnchor="middle">
                    {d.emoji}
                  </text>
                )}
                {editing && sel?.id === w.id ? <circle cx={cx} cy={cy} r={tw * 0.32} fill="none" stroke="#e2b15a" strokeWidth="2" /> : null}
              </g>
            );
          })}
          {/* The floor, then rugs on it */}
          {floorTex ? (
            <>
              <polygon points={[corner, right, iso(size.w, size.d), left].map(pt).join(" ")} fill={`url(#floor-${shownFinish.floor})`} />
              <polygon points={[corner, right, iso(size.w, size.d), left].map(pt).join(" ")} fill="#1a120a" opacity="0.28" />
            </>
          ) : null}
          {floorTint ? <polygon points={[corner, right, iso(size.w, size.d), left].map(pt).join(" ")} fill={floorTint} opacity="0.5" style={{ mixBlendMode: "color", pointerEvents: "none" }} /> : null}
          {tiles}
          {shown.floor
            .filter((f) => footOf(f.id, f.rot).flat)
            .map((f) => {
              const at = ghost?.id === f.id ? ghost : f;
              const fp = footOf(f.id, f.rot);
              const [ex, ey] = iso(at.x, at.y);
              const art = artOf(f.id);
              const m = `matrix(${(fp.w * tw) / 2} ${(fp.w * th) / 2} ${(-fp.d * tw) / 2} ${(fp.d * th) / 2} ${ex} ${ey})`;
              return (
                <g key={f.id} onPointerDown={(e) => onItemDown(e as unknown as ReactPointerEvent, f.id)} onPointerMove={(e) => onItemMove(e as unknown as ReactPointerEvent)} onPointerUp={onItemUp} style={editing ? { cursor: "grab", touchAction: "none" } : { pointerEvents: "none" }}>
                  {glyphUrl(`iso-${f.id}`) ? (
                    // Slanted art already: fit it to the footprint's diamond.
                    <image href={glyphUrl(`iso-${f.id}`)!} x={iso(at.x, at.y + fp.d)[0]} y={iso(at.x, at.y)[1]} width={iso(at.x + fp.w, at.y)[0] - iso(at.x, at.y + fp.d)[0]} height={iso(at.x + fp.w, at.y + fp.d)[1] - iso(at.x, at.y)[1]} preserveAspectRatio="xMidYMid meet" style={{ filter: "brightness(1.2)" }} />
                  ) : art ? (
                    <image href={art} width="1" height="1" preserveAspectRatio="none" transform={m} opacity="0.95" />
                  ) : <polygon points={[iso(at.x, at.y), iso(at.x + fp.w, at.y), iso(at.x + fp.w, at.y + fp.d), iso(at.x, at.y + fp.d)].map(pt).join(" ")} fill="#8a3b2e" opacity="0.8" />}
                  {sel?.id === f.id ? <polygon points={[iso(at.x, at.y), iso(at.x + fp.w, at.y), iso(at.x + fp.w, at.y + fp.d), iso(at.x, at.y + fp.d)].map(pt).join(" ")} fill="none" stroke="#e2b15a" strokeWidth="2" /> : null}
                </g>
              );
            })}
          {/* Where a wall piece can hang */}
          {editing && selIsWall
            ? (["r", "l"] as const).flatMap((wall) =>
                Array.from({ length: wall === "r" ? size.w : size.d }, (_, at) => {
                  const taken = shown.wall.some((w) => w.wall === wall && w.at === at && w.id !== sel!.id);
                  const [cx, cy] = slotCenter(wall, at);
                  return taken ? null : (
                    <circle key={`${wall}${at}`} cx={cx} cy={cy} r={tw * 0.16} fill="#e2b15a55" stroke="#e2b15a" strokeWidth="1.5" style={{ cursor: "pointer" }} onClick={() => putWall({ id: sel!.id, wall, at })} aria-label={`Hang it on the ${wall === "r" ? "right" : "left"} wall, spot ${at + 1}`} role="button" />
                  );
                }),
              )
            : null}
        </svg>
        {sprites.map((s) => (
          <div key={s.key} className="contents">
            {s.el}
          </div>
        ))}
        {roomLight}
      </div>

      {editable && !editing ? (
        <button
          type="button"
          onClick={() => {
            setDraft(layout);
            setEditing(true);
          }} className="journal-tab mt-2.5 h-11 w-full text-[15px] font-semibold">
          Arrange the room
        </button>
      ) : null}
      {editing ? (
        <div className="mt-2 grid min-w-0 grid-cols-1 gap-2">
          {sel ? (
            <div className="journal-note flex flex-wrap items-center gap-2 px-2.5 py-2">
              <Glyph name={`decor-${sel.id}`} emoji={decorById.get(sel.id)?.emoji ?? ""} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-[16px] leading-tight font-semibold">{decorById.get(sel.id)?.name}</span>
                <span className="block text-[12px] text-muted">{selIsWall ? "Tap a glowing spot on a wall to hang it." : "Drag it, or tap a free tile. Shaded tiles are taken."}</span>
              </span>
              {selFloor ? (
                <button type="button" onClick={turn} className="journal-tab flex h-10 items-center gap-1 px-3 text-sm font-medium">
                  <RotateCw className="size-4" aria-hidden /> Turn
                </button>
              ) : null}
              {selFloor || selWall ? (
                <button type="button" onClick={() => putAway(sel.id)} className="journal-tab h-10 px-3 text-sm font-medium">
                  Put away
                </button>
              ) : null}
            </div>
          ) : (
            <p className="font-hand text-[17px] leading-tight text-muted">Tap a piece to pick it up, or bring something out of storage.</p>
          )}
          <div className="flex gap-1.5">
            {(["floor", "wall"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={finishTab === k} onClick={() => setFinishTab(finishTab === k ? null : k)} className="journal-tab h-9 flex-1 text-[13px] font-medium">
                {k === "floor" ? "Floor" : "Walls"}
              </button>
            ))}
          </div>
          {finishTab ? (
            <div className="min-w-0 rounded-lg border border-line p-2">
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {FINISHES[finishTab].map((f) => {
                  const have = finishes.includes(`${finishTab}:${f.id}`);
                  const on = (finishTab === "floor" ? draftFinish.floor : draftFinish.wall) === f.id;
                  const tex = texture(finishTab, f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={async () => {
                        if (!have) {
                          const err = (await onBuyFinish?.(finishTab, f.id)) ?? "Can't buy that here.";
                          if (err) return setNote(err);
                        }
                        setDraftFinish((d) => ({ ...d, [finishTab]: f.id }));
                      }}
                      className={"flex w-20 shrink-0 flex-col items-center gap-1 rounded-lg border p-1 text-[12px] leading-tight " + (on ? "border-[#e2b15a]" : "border-line")}
                    >
                      {tex ? <img src={tex} alt="" className="block size-12 rounded object-cover" /> : <span className="block size-12 rounded" style={{ background: (LOOKS[f.id] ?? look).floor[0] }} />}
                      <span>{f.name}</span>
                      <span className="text-muted">{have ? (on ? "On" : "Yours") : `$${f.price.toLocaleString("en-US")}`}</span>
                      {!have && f.level ? <span className="text-[#c9a54a]">Lv {f.level}+</span> : null}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[12px] text-faint">Tint</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {TINTS.map((t) => {
                  const on = (finishTab === "floor" ? draftFinish.floorTint : draftFinish.wallTint) === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-label={`${t.name} tint`}
                      aria-pressed={on}
                      onClick={() => setDraftFinish((d) => ({ ...d, [finishTab === "floor" ? "floorTint" : "wallTint"]: t.id }))}
                      className={"size-8 rounded-full border-2 " + (on ? "border-[#e2b15a]" : "border-line")}
                      style={{ background: t.id === "none" ? "repeating-linear-gradient(45deg,#888 0 3px,transparent 3px 6px)" : t.color }}
                    />
                  );
                })}
              </div>
            </div>
          ) : null}
          {stored.length ? (
            <div>
              <p className="font-serif text-[15px] font-semibold">In storage</p>
              <div className="-mx-1 mt-1 flex gap-2 overflow-x-auto px-1 pt-0.5 pb-1.5">
                {stored.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      // Out of storage: into the first spot it fits, then move it where you like.
                      const placed = onWall(d.id) ? null : (() => {
                        for (let y = 0; y < size.d; y++) for (let x = 0; x < size.w; x++) if (fitsFloor(draft, { id: d.id, x, y, rot: 0 }, size)) return { id: d.id, x, y, rot: 0 as const };
                        return null;
                      })();
                      if (onWall(d.id)) setSel({ id: d.id });
                      else if (placed) {
                        setDraft((dr) => ({ ...dr, floor: [...dr.floor, placed] }));
                        setSel({ id: d.id });
                        setNote(null);
                      } else setNote("No room on the floor. Put something away first.");
                    }}
                    className="journal-slot flex w-[84px] shrink-0 flex-col items-center gap-0.5 px-1.5 py-1.5 text-[12px]"
                    style={sel?.id === d.id ? { borderColor: "#8a3b2e", borderStyle: "solid" } : undefined}
                  >
                    <Glyph name={`decor-${d.id}`} emoji={d.emoji} size={38} />
                    <span className="line-clamp-2 text-center leading-tight">{d.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setSel(null);
                setNote(null);
                setDraft(layout);
                setDraftFinish(baseFinish);
                setFinishTab(null);
              }} className="journal-tab flex h-11 items-center gap-1 px-3.5 text-sm font-medium">
              <Undo2 className="size-4" aria-hidden /> Cancel
            </button>
            <button type="button" disabled={saving} onClick={() => void save()} className="journal-button h-11 min-w-0 flex-1 text-[15px] font-semibold disabled:opacity-50">
              {saving ? "Saving…" : "Done"}
            </button>
          </div>
        </div>
      ) : null}
      {note ? <p className="mt-2 text-xs text-accent">{note}</p> : null}
    </div>
  );
}

/** What moves on a piece: a fire, steam, bubbles, a screen, a pendulum, a lighthouse lens. */
function PieceFx({ fx, w }: { fx: Fx[]; w: number }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {fx.map((x, i) => {
        if (x.kind === "rock") return null;
        const at = { left: `${x.x * 100}%`, top: `${x.y * 100}%` };
        const disc = (r: number) => ({ ...at, width: r * 2 * w, height: r * 2 * w });
        if (x.kind === "fire")
          return (
            <span key={i}>
              <span className="rfx rfx-fire" style={disc(x.r)} />
              {[0, 0.6, 1.2].map((d, k) => (
                <span key={k} className="rfx rfx-ember" style={{ left: `${(x.x + (k - 1) * x.r * 0.5) * 100}%`, top: `${(x.y - x.r * 0.3) * 100}%`, animationDelay: `${d}s` }} />
              ))}
            </span>
          );
        if (x.kind === "flame") return <span key={i} className="rfx rfx-flame" style={disc(x.r)} />;
        if (x.kind === "screen") return <span key={i} className="rfx rfx-screen" style={disc(x.r)} />;
        if (x.kind === "jukebox") return <span key={i} className="rfx rfx-juke" style={disc(x.r)} />;
        if (x.kind === "sweep") return <span key={i} className="rfx rfx-sweep" style={disc(x.r)} />;
        if (x.kind === "blink") return <span key={i} className="rfx rfx-blink" style={at} />;
        if (x.kind === "pendulum") return <span key={i} className="rfx rfx-pendulum" style={{ left: at.left, top: `${(x.y - x.r * 2) * 100}%`, height: x.r * 2.4 * w }} />;
        if (x.kind === "steam")
          return (
            <span key={i}>
              {[0, 0.9, 1.7].map((d, k) => (
                <span key={k} className="rfx rfx-steam" style={{ ...at, animationDelay: `${d}s` }} />
              ))}
            </span>
          );
        return (
          <span key={i}>
            {[0, 0.5, 1.1, 1.7].map((d, k) => (
              <span key={k} className="rfx rfx-bubble" style={{ left: `${(x.x - 0.15 + k * 0.1) * 100}%`, top: `${x.y * 100}%`, animationDelay: `${d}s` }} />
            ))}
          </span>
        );
      })}
    </span>
  );
}
