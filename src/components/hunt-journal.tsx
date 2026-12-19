/**
 * The Hunt's field journal, drawn: small ink-and-wash pieces used across the Hunt's screens (styles.css
 * `.journal-*` is the paper and leather). These are drawn in code as stand-ins in the style of the
 * Hollow Creek art (ink line, a grey-green wash, a dusty red or amber accent); painted plates can
 * replace them one for one.
 */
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
      <svg viewBox="0 0 44 44" width={size} height={size} className="relative">
        <circle cx="22" cy="22" r="19" fill="#fffaf0" stroke={INK} strokeWidth="1.6" />
        <circle cx="22" cy="22" r="15.5" fill={tint} opacity="0.16" />
        {hot ? (
          <g fill="none" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
            <path d="M22 9c1 5 7 7 7 14a7 7 0 0 1-14 0c0-3 2-5 3-7 1 2 2 3 3 3 0-4-1-6 1-10z" fill={RED} fillOpacity="0.85" />
            <path d="M22 20c1 2 3 3 3 6a3 3 0 0 1-6 0c0-2 2-3 3-6z" fill={AMBER} />
            <path d="M13 33h18" />
          </g>
        ) : warm ? (
          <g fill="none" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
            <path d="M22 13c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-4 2-5 1 1 1 2 2 2 0-3-1-4 1-7z" fill={AMBER} fillOpacity="0.8" />
            <path d="M14 32c3-1 5-1 8 0s5 1 8 0" />
          </g>
        ) : (
          <g fill="none" stroke={INK} strokeWidth="1.5" strokeLinecap="round">
            <path d="M22 10v24M11.6 16l20.8 12M11.6 28l20.8-12" stroke={FROST} strokeWidth="3" opacity="0.5" />
            <path d="M22 10v24M11.6 16l20.8 12M11.6 28l20.8-12" />
            <path d="M19 13l3 3 3-3M19 31l3-3 3 3M13 20l4-1-1-4M31 24l-4 1 1 4M13 24l4 1-1 4M31 20l-4-1 1-4" />
          </g>
        )}
      </svg>
    </span>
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

/** The journal's tab icons: a folded map, a field journal, a camera, a gear bag, a speech scrap. */
export function InkIcon({ name, size = 24, on = false }: { name: "map" | "journal" | "camera" | "bag" | "letters" | "boards" | "hunt"; size?: number; on?: boolean }) {
  const wash = on ? RED : WASH;
  const g = { fill: "none", stroke: INK, strokeWidth: 1.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      {name === "map" ? (
        <g {...g}>
          <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill={wash} fillOpacity="0.22" />
          <path d="M9 4v14M15 6v14" />
          <path d="M11 11c1-1 2 1 3 0" strokeDasharray="1 2" />
        </g>
      ) : name === "journal" ? (
        <g {...g}>
          <path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z" fill={wash} fillOpacity="0.22" />
          <path d="M6 3v18M4 7h3M4 12h3M4 17h3M10 8h6M10 12h4" />
        </g>
      ) : name === "camera" ? (
        <g {...g}>
          <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" fill={wash} fillOpacity="0.22" />
          <circle cx="12" cy="13.5" r="3.6" />
          <circle cx="12" cy="13.5" r="1.2" fill={INK} />
        </g>
      ) : name === "bag" ? (
        <g {...g}>
          <path d="M6 9h12l1 11H5z" fill={wash} fillOpacity="0.22" />
          <path d="M9 9V7a3 3 0 0 1 6 0v2M5.6 14h12.8M10 14v2h4v-2" />
        </g>
      ) : name === "letters" ? (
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
