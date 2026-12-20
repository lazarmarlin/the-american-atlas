/**
 * Sky reactions: sent in a chat like a sticker (stickers.ts, set "sky"), they play across the chat's
 * background for a few seconds, for everyone there, then the chat's own wallpaper comes back.
 * A storm (dark clouds, rain, lightning), good morning (the sun rising with a big glow), good night
 * (the sun going down and the stars coming out), a meteor shower, zooming out from Earth to the
 * Milky Way, fireworks, and the northern lights. Drawn with CSS (styles.css, .skyr-*).
 */
import { useEffect, useMemo, type CSSProperties } from "react";

export const SKY_REACTION_MS = 5600;

const rand = (seed: number) => {
  let h = seed * 2654435761;
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
};
const v = (o: Record<string, string | number>) => o as CSSProperties;

export function SkyReaction({ id, play, onDone }: { id: string; play: number; onDone: () => void }) {
  useEffect(() => {
    void import("@/lib/sfx").then((m) => m.skySound(id));
    const t = window.setTimeout(onDone, SKY_REACTION_MS);
    return () => window.clearTimeout(t);
    // Once per play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, play]);
  const r = useMemo(() => rand(play * 7919 + id.length), [id, play]);
  const stars = useMemo(() => Array.from({ length: 70 }, () => ({ x: r() * 100, y: r() * 75, s: 1 + r() * 2, d: r() * 2.5 })), [r]);
  return (
    <div key={play} aria-hidden data-testid="sky-reaction" data-kind={id} className={`skyr skyr-${id.slice(4)} pointer-events-none absolute inset-0 -z-10 overflow-hidden`}>
      {id === "sky-storm" ? (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#11131f, #2a2f45 60%, #3a3f52)" }} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skyr-cloud" style={v({ top: `${-4 + i * 7}%`, left: `${-30 + i * 22}%`, "--d": `${i * 0.15}s` })} />
          ))}
          <div className="skyr-rain" />
          <svg className="skyr-bolt" style={v({ "--d": "1.15s" })} viewBox="0 0 100 300" preserveAspectRatio="none">
            <path d="M58 0 L40 110 L56 110 L34 210 L48 210 L30 300" fill="none" stroke="#fffbe0" strokeWidth="3" />
          </svg>
          <svg className="skyr-bolt skyr-bolt2" style={v({ "--d": "2.75s" })} viewBox="0 0 100 300" preserveAspectRatio="none">
            <path d="M30 0 L48 90 L34 90 L60 190 L46 190 L70 300" fill="none" stroke="#fffbe0" strokeWidth="3" />
          </svg>
          <div className="skyr-flash" style={v({ "--d": "1.15s" })} />
          <div className="skyr-flash" style={v({ "--d": "2.75s" })} />
        </>
      ) : null}
      {id === "sky-morning" ? (
        <>
          <div className="skyr-fill skyr-dawn" />
          <div className="skyr-rays" />
          <div className="skyr-glow" />
          <div className="skyr-sun" />
          <div className="skyr-hills" />
        </>
      ) : null}
      {id === "sky-night" ? (
        <>
          <div className="skyr-fill skyr-dusk" />
          <div className="skyr-setsun" />
          {stars.slice(0, 50).map((s, i) => (
            <span key={i} className="skyr-star" style={v({ left: `${s.x}%`, top: `${s.y * 0.8}%`, width: s.s, height: s.s, "--d": `${1 + s.d}s` })} />
          ))}
          <div className="skyr-moon" />
          <div className="skyr-hills skyr-hills-night" />
        </>
      ) : null}
      {id === "sky-meteors" ? (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#070a1c, #141a3a 70%, #232850)" }} />
          {stars.slice(0, 45).map((s, i) => (
            <span key={i} className="skyr-star skyr-star-on" style={v({ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s })} />
          ))}
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} className={"skyr-meteor" + (i === 7 ? " skyr-fireball" : "")} style={v({ left: `${20 + r() * 90}%`, top: `${-10 + r() * 45}%`, "--d": `${0.3 + i * 0.28 + r() * 0.2}s` })} />
          ))}
        </>
      ) : null}
      {id === "sky-zoom" ? (
        <>
          <div className="skyr-fill skyr-space" />
          {stars.map((s, i) => (
            <span key={i} className="skyr-warp" style={v({ "--a": `${(i / stars.length) * 360}deg`, "--d": `${1.1 + s.d * 0.4}s` })} />
          ))}
          <div className="skyr-earth" />
          <div className="skyr-moonpass" />
          <div className="skyr-galaxy" />
        </>
      ) : null}
      {id === "sky-fireworks" ? (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#0b0a20, #1d1940 75%, #2a2140)" }} />
          {Array.from({ length: 7 }, (_, k) => {
            const x = 12 + r() * 76;
            const y = 12 + r() * 45;
            const c = ["#ff5a5a", "#ffd34a", "#6ad7ff", "#ff8ad8", "#9dff7a", "#ffffff", "#ffa24a"][k % 7];
            return (
              <div key={k} className="skyr-burst" style={v({ left: `${x}%`, top: `${y}%`, "--c": c!, "--d": `${0.2 + k * 0.6}s` })}>
                <span className="skyr-trail" />
                {Array.from({ length: 18 }, (_, i) => (
                  <span key={i} className="skyr-spark" style={v({ "--a": `${(i / 18) * 360}deg` })} />
                ))}
              </div>
            );
          })}
        </>
      ) : null}
      {id === "sky-aurora" ? (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#050b1a, #0e1c33 70%, #12263a)" }} />
          {stars.slice(0, 40).map((s, i) => (
            <span key={i} className="skyr-star skyr-star-on" style={v({ left: `${s.x}%`, top: `${s.y * 0.7}%`, width: s.s, height: s.s })} />
          ))}
          <div className="skyr-band" style={v({ "--c1": "rgba(90,230,160,.75)", "--c2": "rgba(90,230,160,0)", top: "8%", "--d": "0s" })} />
          <div className="skyr-band" style={v({ "--c1": "rgba(180,120,240,.6)", "--c2": "rgba(180,120,240,0)", top: "2%", "--d": "0.6s" })} />
          <div className="skyr-band" style={v({ "--c1": "rgba(120,255,200,.5)", "--c2": "rgba(120,255,200,0)", top: "16%", "--d": "1.2s" })} />
          <div className="skyr-hills skyr-hills-night" />
        </>
      ) : null}
    </div>
  );
}
