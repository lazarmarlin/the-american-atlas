/**
 * The window in your room (room-life.ts): the real time of day and the weather where you are,
 * drawn on the wall's slant. Now and then something peeks in; tap it to photograph it.
 */
import { useEffect, useState } from "react";
import { useCreatureArt } from "@/lib/cryptid-art";
import { creatureById, huntTile, windowOf } from "@/lib/cryptids";
import { setTileWeather, tileWeatherFor, type SkyNow } from "@/lib/hunt-sky";
import { huntFix } from "@/lib/hunt-fix";
import { lastKnownFix } from "@/lib/nearby";
import { peekAt, peekSlot, phaseAt, type SkyPhase } from "@/lib/room-life";

/** A matrix taking the unit square onto the window's quad: [a, b, c, d, e, f]. */
export type Quad = [number, number, number, number, number, number];
const at = (m: Quad, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const SKY: Record<SkyPhase, [string, string]> = {
  night: ["#0b1530", "#1d2b52"],
  dawn: ["#f4a26b", "#8fb4e0"],
  day: ["#5ea3e6", "#bfe0f7"],
  dusk: ["#2d2a5a", "#e3835b"],
};
const GRAY: Record<SkyPhase, [string, string]> = {
  night: ["#121722", "#232a37"],
  dawn: ["#8d8f99", "#b9bcc4"],
  day: ["#9aa4b0", "#cdd3da"],
  dusk: ["#4b4b5c", "#8d8088"],
};

/** Where you are (the hunt's last fix, or the last one the app knew) and its weather, kept fresh. */
export function useOutside() {
  const [now, setNow] = useState(() => Date.now());
  const [sky, setSky] = useState<SkyNow | null>(null);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const win = windowOf(now);
  useEffect(() => {
    const fix = huntFix(12 * 3_600_000) ?? lastKnownFix();
    if (!fix) return;
    const tile = huntTile(fix.lat, fix.lon);
    const kept = tileWeatherFor(tile, win);
    if (kept) {
      setSky(kept);
      return;
    }
    let live = true;
    void import("@/lib/hunt-weather")
      .then(({ huntWeather }) => huntWeather({ data: { tiles: [tile] } }))
      .then((r) => {
        const w = r.weather[tile];
        if (w) setTileWeather(tile, r.win, w);
        if (live) setSky(w ?? null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [win]);
  const d = new Date(now);
  return { now, hour: d.getHours() + d.getMinutes() / 60, sky };
}

export function RoomWindow({ m, uid, trim, onPeek }: { m: Quad; uid: string; trim: string; onPeek?: (slot: number, kind: string) => void }) {
  const { now, hour, sky } = useOutside();
  const phase = phaseAt(hour);
  const kind = sky?.kind ?? "clear";
  const gray = kind !== "clear" && kind !== "cloud";
  const [top, bottom] = (gray ? GRAY : SKY)[phase];
  const night = phase === "night";
  // Snow falling, or (with the winter forecast) lying on the ground.
  const snowy = Boolean(sky && (sky.kind === "snow" || (sky as { snowCover?: boolean }).snowCover));
  const slot = peekSlot(now);
  const peek = onPeek ? peekAt(slot) : null;
  const [snapped, setSnapped] = useState<number | null>(null);
  const art = useCreatureArt(peek && snapped !== slot ? peek.id : null, "thumb");
  const corners = [at(m, 0, 0), at(m, 1, 0), at(m, 1, 1), at(m, 0, 1)];
  const poly = corners.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");
  // The peeker sits low in the window, upright (screen space, not slanted).
  const [px, py] = at(m, 0.5, 1);
  const width = Math.hypot(corners[1]![0] - corners[0]![0], corners[1]![1] - corners[0]![1]);
  // Big enough to notice: most of the window's height.
  const size = Math.max(width, m[3]) * 0.85;
  const stars = night && !gray ? [0.15, 0.32, 0.5, 0.71, 0.86, 0.24, 0.62, 0.42].map((x, i) => [x, 0.08 + ((i * 37) % 40) / 100]) : [];
  return (
    <g aria-label={`Window: ${phase}${sky ? `, ${kind}` : ""}${peek ? ", something's peeking in" : ""}`}>
      <defs>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
        <clipPath id={`win-${uid}`}>
          <polygon points={poly} />
        </clipPath>
      </defs>
      <g transform={`matrix(${m.join(" ")})`}>
        <rect x="0" y="0" width="1" height="1" fill={`url(#sky-${uid})`} />
        {stars.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="0.012" fill="#fff" opacity="0.85" />
        ))}
        {!gray ? (
          night ? (
            <circle cx="0.72" cy="0.2" r="0.08" fill="#f3efd8" />
          ) : (
            <circle cx={phase === "dawn" ? 0.22 : phase === "dusk" ? 0.78 : 0.7} cy={phase === "day" ? 0.2 : 0.5} r="0.09" fill={phase === "day" ? "#fff4c2" : "#ffcf8a"} />
          )
        ) : null}
        {kind === "cloud" || gray ? (
          <g fill={night ? "#2c3446" : "#eef1f4"} opacity={gray ? 0.9 : 0.8}>
            <ellipse cx="0.3" cy="0.25" rx="0.22" ry="0.07" />
            <ellipse cx="0.68" cy="0.33" rx="0.25" ry="0.08" />
          </g>
        ) : null}
        {/* Treeline, white with snow on the ground */}
        <path d="M0 1 L0 0.78 L0.08 0.62 L0.16 0.78 L0.22 0.66 L0.3 0.8 L0.4 0.6 L0.5 0.8 L0.58 0.68 L0.66 0.8 L0.76 0.58 L0.86 0.8 L0.93 0.7 L1 0.8 L1 1 Z" fill={night ? "#0a0f12" : "#1f3a2a"} />
        {snowy ? <rect x="0" y="0.9" width="1" height="0.1" fill={night ? "#9aa7bd" : "#f4f7fb"} /> : null}
        {kind === "rain" || kind === "storm" || kind === "ice" ? (
          <g stroke={night ? "#8fa4c8" : "#e8f0fa"} strokeWidth="1" vectorEffect="non-scaling-stroke" opacity="0.7">
            <animateTransform attributeName="transform" type="translate" from="0 -0.2" to="0 0.2" dur="0.6s" repeatCount="indefinite" />
            {[0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.18, 0.48, 0.78].map((x, i) => (
              <line key={i} x1={x} y1={(i * 0.13) % 0.8} x2={x - 0.03} y2={((i * 0.13) % 0.8) + 0.12} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        ) : null}
        {kind === "snow" ? (
          <g fill="#fff" opacity="0.9">
            <animateTransform attributeName="transform" type="translate" from="0 -0.15" to="0 0.15" dur="3s" repeatCount="indefinite" />
            {[0.12, 0.3, 0.46, 0.63, 0.8, 0.22, 0.55, 0.88, 0.38, 0.7].map((x, i) => (
              <circle key={i} cx={x} cy={(i * 0.17) % 0.9} r="0.015" />
            ))}
          </g>
        ) : null}
        {kind === "fog" ? <rect x="0" y="0" width="1" height="1" fill="#dde3e8" opacity="0.55" /> : null}
        {kind === "storm" ? (
          <rect x="0" y="0" width="1" height="1" fill="#fff" opacity="0">
            <animate attributeName="opacity" values="0;0;0.7;0;0.5;0;0;0;0;0" dur="5s" repeatCount="indefinite" />
          </rect>
        ) : null}
      </g>
      {/* Something peeking in: tap to photograph it */}
      {peek && snapped !== slot ? (
        <g clipPath={`url(#win-${uid})`}>
          {art ? (
            <image href={art} x={px - size / 2} y={py - size * 0.8} width={size} height={size} preserveAspectRatio="xMidYMax meet" style={{ filter: night ? "brightness(0.55)" : undefined }} />
          ) : (
            <g fill={peek.color || "#e9d36a"}>
              <circle cx={px - size * 0.1} cy={py - size * 0.32} r={size * 0.05} />
              <circle cx={px + size * 0.1} cy={py - size * 0.32} r={size * 0.05} />
            </g>
          )}
        </g>
      ) : null}
      {peek && snapped !== slot ? (
        <polygon
          points={poly}
          fill="transparent"
          role="button"
          aria-label={`Photograph the ${creatureById.get(peek.id)?.name ?? "creature"} at the window`}
          style={{ cursor: "pointer", pointerEvents: "all" }}
          onPointerDown={(e) => {
            e.stopPropagation();
            setSnapped(slot);
            onPeek?.(slot, peek.id);
          }}
        />
      ) : null}
      {/* Frame and cross bars */}
      <g transform={`matrix(${m.join(" ")})`} fill="none" stroke={trim} vectorEffect="non-scaling-stroke">
        <rect x="0" y="0" width="1" height="1" strokeWidth="4" vectorEffect="non-scaling-stroke" />
        <line x1="0.5" y1="0" x2="0.5" y2="1" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        <line x1="0" y1="0.5" x2="1" y2="0.5" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </g>
    </g>
  );
}
