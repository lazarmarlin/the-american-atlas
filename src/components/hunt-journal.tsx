/**
 * The Hunt's field journal, drawn: small ink-and-wash pieces used across the Hunt's screens (styles.css
 * `.journal-*` is the paper and leather). These are drawn in code as stand-ins in the style of the
 * Hollow Creek art (ink line, a grey-green wash, a dusty red or amber accent). The painted pieces
 * (art/sightings/hunt-ui, shipped as public/hunt-ui by scripts/prep-hunt-ui.py) are used where there is one.
 */
const ART = "/hunt-ui";
const INK = "#2a2620";
const WASH = "#7d8f7a";
const RED = "#8a3b2e";
const AMBER = "#c08a2c";
const FROST = "#7fa6b8";

/** How close the tracks are: an ember (hot), a small flame (warm), a frost crystal (cold). */
export function WarmthBadge({ word, size = 44 }: { word: "Hot" | "Warm" | "Cold" | string; size?: number }) {
  const hot = word === "Hot";
  const warm = word === "Warm";
  const tint = hot ? RED : warm ? AMBER : FROST;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-hidden>
      {hot || warm ? <span className="journal-pulse absolute inset-1 rounded-full" style={{ background: tint, animation: `journal-pulse ${hot ? 1.4 : 2.4}s ease-out infinite` }} /> : null}
      <img src={`${ART}/badge-${hot ? "hot" : warm ? "warm" : "cold"}.webp`} alt="" width={size} height={size} draggable={false} className="relative rounded-full" style={{ boxShadow: `0 0 0 1.5px ${INK}33` }} />
    </span>
  );
}

/** A painted plate for a piece of gear: binoculars, night vision, thermal, trail cam, plaster kit, newspaper. */
const PLATE: Record<string, string> = { binoculars: "binoculars", "night-vision": "night-vision", thermal: "thermal", "trail-cam": "trail-cam", "plaster-kit": "plaster", newspaper: "newspaper" };
export function hasGearPlate(kind: string): boolean {
  return kind in PLATE;
}
export function GearPlate({ kind, size = 48, dim = false, className = "" }: { kind: string; size?: number; dim?: boolean; className?: string }) {
  const name = PLATE[kind];
  if (!name) return null;
  return (
    <img
      src={`${ART}/gear-${name}.webp`}
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={"shrink-0 rounded-[10px] object-cover " + (dim ? "opacity-45 grayscale-[.6] " : "") + className}
      style={{ boxShadow: "0 0 0 1px rgb(107 74 42 / .25), 0 1px 3px rgb(74 48 24 / .18)" }}
    />
  );
}

/** A small compass rose, for the corner of the hunt card. `turn` points north that many degrees round. */
export function CompassRose({ size = 40, turn = 0 }: { size?: number; turn?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden>
      <circle cx="20" cy="20" r="17" fill={WASH} fillOpacity="0.14" stroke={INK} strokeWidth="1.2" />
      <circle cx="20" cy="20" r="13" fill="none" stroke={INK} strokeWidth="0.6" strokeDasharray="1 3" />
      <g transform={`rotate(${turn} 20 20)`}>
        <path d="M20 4l3.5 16L20 36l-3.5-16z" fill="#fffaf0" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M20 4l3.5 16h-7z" fill={RED} stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M4 20l16-2.5L36 20l-16 2.5z" fill="#fffaf0" stroke={INK} strokeWidth="0.9" strokeLinejoin="round" opacity="0.9" />
      </g>
      <circle cx="20" cy="20" r="1.6" fill={INK} />
    </svg>
  );
}

/** The journal's tab icons: a folded map, a field journal, a camera, a gear bag (painted), a speech scrap, a list, tracks. */
export function InkIcon({ name, size = 24, on = false }: { name: "map" | "journal" | "camera" | "bag" | "letters" | "boards" | "hunt"; size?: number; on?: boolean }) {
  if (name === "map" || name === "journal" || name === "camera" || name === "bag") {
    return (
      <img
        src={`${ART}/tab-${name}.webp`}
        alt=""
        aria-hidden
        width={size}
        height={size}
        draggable={false}
        className="shrink-0 object-contain transition-transform"
        style={{ transform: on ? "scale(1.12) rotate(-3deg)" : undefined, filter: on ? "sepia(.5) saturate(1.6) hue-rotate(-12deg)" : undefined }}
      />
    );
  }
  const wash = on ? RED : WASH;
  const g = { fill: "none", stroke: INK, strokeWidth: 1.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      {name === "letters" ? (
        <g {...g}>
          <path d="M4 6h16v11H10l-4 3v-3H4z" fill={wash} fillOpacity="0.22" />
          <path d="M8 10h8M8 13h5" />
        </g>
      ) : name === "boards" ? (
        <g {...g}>
          <path d="M5 4h14v16H5z" fill={wash} fillOpacity="0.22" />
          <path d="M8 9l1.5 1.5L12 8M8 15l1.5 1.5L12 14M14 9.5h3M14 15.5h3" />
        </g>
      ) : (
        <g {...g}>
          <path d="M8 4c2 0 3 2 3 5s-1 5-3 5-3-2-3-5 1-5 3-5zM16 10c2 0 3 2 3 5s-1 5-3 5-3-2-3-5 1-5 3-5z" fill={wash} fillOpacity="0.22" />
          <path d="M6.5 16.5h3M14.5 6.5h3" />
        </g>
      )}
    </svg>
  );
}

/** The camera's shot counter: little lamps on the trail cam's housing, lit for shots left. */
export function ShotLamps({ left, of }: { left: number; of: number }) {
  return (
    <span className="flex items-center gap-1.5" aria-hidden>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className="block size-3 rounded-full" style={i < left ? { background: "#ffb43a", boxShadow: "0 0 6px #ffb43a, inset 0 -1px 1px rgba(0,0,0,.3)" } : { background: "#3a342a", boxShadow: "inset 0 1px 2px rgba(0,0,0,.6)" }} />
      ))}
    </span>
  );
}
