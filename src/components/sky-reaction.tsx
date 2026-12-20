/**
 * Sky reactions: sent in a chat like a sticker (stickers.ts, set "sky"), they play across the chat's
 * background for a few seconds, for everyone there, then the chat's own wallpaper comes back.
 * Drawn with CSS and a little SVG (styles.css, .skyr-*); each has a sound (sfx.ts skySound).
 *
 * `side`: who sent it ("mine" on the right, "theirs" on the left), for the ones that only rain on
 * one side of the chat.
 */
import { useEffect, useMemo, type CSSProperties, type ReactNode } from "react";

export const SKY_REACTION_MS = 5600;

const rand = (seed: number) => {
  let h = (seed * 2654435761) >>> 0;
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
};
const v = (o: Record<string, string | number | undefined>) => o as CSSProperties;
const n = (k: number) => Array.from({ length: k }, (_, i) => i);

/** Rows of hills (or a ridge), back to front, in the given colors. */
function Hills({ colors, low = false }: { colors: string[]; low?: boolean }) {
  const shapes = [
    "polygon(0 55%, 10% 35%, 22% 50%, 35% 28%, 48% 48%, 60% 30%, 74% 52%, 86% 34%, 100% 46%, 100% 100%, 0 100%)",
    "polygon(0 62%, 14% 48%, 28% 64%, 42% 44%, 58% 62%, 70% 46%, 84% 66%, 100% 50%, 100% 100%, 0 100%)",
    "polygon(0 70%, 18% 58%, 34% 72%, 50% 56%, 66% 74%, 82% 60%, 100% 72%, 100% 100%, 0 100%)",
  ];
  return (
    <>
      {colors.map((c, i) => (
        <div key={i} className="skyr-hill" style={{ background: c, height: `${(low ? 12 : 18) + i * 4}%`, clipPath: shapes[i % 3] }} />
      ))}
    </>
  );
}
/** A pine treeline along the bottom. */
function Trees({ color, h = 16 }: { color: string; h?: number }) {
  const pts: string[] = ["0% 100%"];
  for (let i = 0; i <= 40; i++) {
    const x = (i / 40) * 100;
    pts.push(`${x}% ${i % 2 ? 100 - (55 + ((i * 37) % 30)) : 100 - (10 + ((i * 13) % 12))}%`);
  }
  pts.push("100% 100%");
  return <div className="skyr-hill" style={{ background: color, height: `${h}%`, clipPath: `polygon(${pts.join(", ")})` }} />;
}
function Stars({ r, count, top = 80, on = false }: { r: () => number; count: number; top?: number; on?: boolean }) {
  return (
    <>
      {n(count).map((i) => {
        const s = 1 + r() * 2.2;
        return <span key={i} className={"skyr-star" + (on ? " skyr-star-on" : "")} style={v({ left: `${r() * 100}%`, top: `${r() * top}%`, width: s, height: s, "--d": `${r() * 2.4}s`, "--tw": `${1.2 + r() * 1.8}s` })} />;
      })}
    </>
  );
}
/** Soft clouds drifting across. */
function Clouds({ r, count, color, top = 30, dark = false }: { r: () => number; count: number; color: string; top?: number; dark?: boolean }) {
  return (
    <>
      {n(count).map((i) => (
        <div key={i} className={"skyr-puff" + (dark ? " skyr-puff-dark" : "")} style={v({ "--c": color, left: `${-25 + r() * 100}%`, top: `${r() * top}%`, width: `${45 + r() * 50}%`, height: `${9 + r() * 9}%`, "--d": `${r() * 0.6}s`, "--x": `${8 + r() * 14}%` })} />
      ))}
    </>
  );
}
const heart = "M12 21 C12 21 2 14 2 8 A5 5 0 0 1 12 6 A5 5 0 0 1 22 8 C22 14 12 21 12 21 Z";
const bat = "M0 6 C3 2 6 2 8 5 C9 3 10 3 11 4 C12 3 13 3 14 5 C16 2 19 2 22 6 C19 5 17 6 16 8 C14 7 13 8 11 9 C9 8 8 7 6 8 C5 6 3 5 0 6 Z";
const foot = "M30 2 C34 2 37 5 37 9 L38 12 C44 13 48 17 49 24 L52 40 C53 45 51 48 49 46 L46 34 L45 42 L44 50 L47 64 L52 76 L45 78 L40 66 L36 54 L32 54 L30 66 L27 78 L20 77 L24 64 L25 50 L23 40 L21 30 L16 44 C15 48 12 47 12 44 L15 26 C16 18 20 13 25 12 L24 8 C24 4 26 2 30 2 Z";

export function SkyReaction({ id, play, side = "mine", onDone }: { id: string; play: number; side?: "mine" | "theirs"; onDone: () => void }) {
  useEffect(() => {
    void import("@/lib/sfx").then((m) => m.skySound(id));
    const t = window.setTimeout(onDone, SKY_REACTION_MS);
    return () => window.clearTimeout(t);
    // Once per play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, play]);
  const scene = useMemo(() => drawScene(id, rand(play * 7919 + id.length * 31), side), [id, play, side]);
  return (
    <div key={play} aria-hidden data-testid="sky-reaction" data-kind={id} className={`skyr skyr-s-${id.slice(4)} pointer-events-none absolute inset-0 -z-10 overflow-hidden`}>
      {scene}
    </div>
  );
}

function drawScene(id: string, r: () => number, side: "mine" | "theirs"): ReactNode {
  switch (id) {
    case "sky-storm":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#0d0f1a, #1f2336 45%, #33384c 80%, #3d4152)" }} />
          <div className="skyr-flash skyr-flash-sky" style={v({ "--d": "1.15s" })} />
          <div className="skyr-flash skyr-flash-sky" style={v({ "--d": "2.75s" })} />
          <Clouds r={r} count={7} color="#3e4358" top={22} dark />
          <Clouds r={r} count={5} color="#2a2e40" top={10} dark />
          <svg className="skyr-bolt" style={v({ "--d": "1.15s", left: "46%" })} viewBox="0 0 100 300" preserveAspectRatio="none">
            <path d="M58 0 L44 80 L56 82 L38 170 L50 172 L30 300 M44 80 L26 120 M38 170 L62 215" fill="none" stroke="#fffbe8" strokeWidth="3" strokeLinejoin="round" />
          </svg>
          <svg className="skyr-bolt" style={v({ "--d": "2.75s", left: "12%", height: "52%" })} viewBox="0 0 100 300" preserveAspectRatio="none">
            <path d="M34 0 L48 90 L36 92 L60 190 L48 192 L70 300 M48 90 L72 130" fill="none" stroke="#fffbe8" strokeWidth="3" strokeLinejoin="round" />
          </svg>
          <div className="skyr-rain skyr-rain-far" />
          <div className="skyr-rain" />
          <Hills colors={["#1d2130", "#141722"]} low />
          {n(18).map((i) => (
            <span key={i} className="skyr-splash" style={v({ left: `${r() * 100}%`, bottom: `${r() * 8}%`, "--d": `${r() * 0.8}s` })} />
          ))}
          <div className="skyr-flash" style={v({ "--d": "1.15s" })} />
          <div className="skyr-flash" style={v({ "--d": "2.75s" })} />
        </>
      );
    case "sky-morning":
      return (
        <>
          <div className="skyr-fill skyr-dawn" />
          <div className="skyr-rays" />
          <div className="skyr-glow" />
          <div className="skyr-sun" />
          <Clouds r={r} count={5} color="#ffc9a0" top={40} />
          {n(5).map((i) => (
            <svg key={i} className="skyr-bird" style={v({ top: `${18 + i * 5 + r() * 6}%`, "--d": `${0.8 + i * 0.25}s`, width: 16 + r() * 8 })} viewBox="0 0 24 10">
              <path d="M0 6 Q6 0 12 6 Q18 0 24 6" fill="none" stroke="#3a2840" strokeWidth="2" strokeLinecap="round" />
            </svg>
          ))}
          <div className="skyr-mist" />
          <Hills colors={["#8a5a7c", "#5e3d63", "#3d2a48"]} />
        </>
      );
    case "sky-night":
      return (
        <>
          <div className="skyr-fill skyr-dusk" />
          <div className="skyr-setsun" />
          <Stars r={r} count={60} top={62} />
          <div className="skyr-moon" />
          <span className="skyr-meteor" style={v({ left: "78%", top: "8%", "--d": "3.6s" })} />
          <Hills colors={["#232650", "#151838", "#0a0d1e"]} />
          {n(14).map((i) => (
            <span key={i} className="skyr-firefly" style={v({ left: `${r() * 100}%`, bottom: `${3 + r() * 14}%`, "--d": `${1.6 + r() * 2.6}s` })} />
          ))}
        </>
      );
    case "sky-meteors":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#05081a, #111737 60%, #222852)" }} />
          <div className="skyr-milky" />
          <Stars r={r} count={80} on />
          {n(16).map((i) => (
            <span key={i} className={"skyr-meteor" + (i === 9 ? " skyr-fireball" : "")} style={v({ left: `${30 + r() * 80}%`, top: `${-10 + r() * 40}%`, width: `${90 + r() * 120}px`, "--d": `${0.3 + i * 0.26 + r() * 0.2}s` })} />
          ))}
          <Trees color="#070914" />
        </>
      );
    case "sky-zoom":
      return (
        <>
          <div className="skyr-fill skyr-space" />
          {n(8).map((i) => (
            <div key={i} className="skyr-rush" style={v({ left: `${r() * 80}%`, top: `${r() * 80}%`, "--d": `${i * 0.08}s` })} />
          ))}
          <Stars r={r} count={60} on />
          {n(70).map((i) => (
            <span key={i} className="skyr-warp" style={v({ "--a": `${(i / 70) * 360}deg`, "--d": `${1.1 + r() * 0.9}s` })} />
          ))}
          <div className="skyr-earth">
            <div className="skyr-earth-land" />
            <div className="skyr-earth-clouds" />
          </div>
          <div className="skyr-moonpass" />
          <div className="skyr-galaxy">
            <div className="skyr-galaxy-arms" />
            <div className="skyr-galaxy-core" />
          </div>
        </>
      );
    case "sky-fireworks":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#08071a, #1a1640 70%, #2c2148)" }} />
          <div className="skyr-smoke" />
          {n(8).map((k) => {
            const c = ["#ff5a5a", "#ffd34a", "#6ad7ff", "#ff8ad8", "#9dff7a", "#ffffff", "#ffa24a", "#c08aff"][k]!;
            return (
              <div key={k} className="skyr-burst" style={v({ left: `${10 + r() * 80}%`, top: `${10 + r() * 42}%`, "--c": c, "--d": `${0.3 + k * 0.55}s`, "--size": `${12 + r() * 10}vmin` })}>
                <span className="skyr-trail" />
                <span className="skyr-pop" />
                {n(24).map((i) => (
                  <span key={i} className="skyr-spark" style={v({ "--a": `${(i / 24) * 360 + r() * 8}deg` })} />
                ))}
                {n(10).map((i) => (
                  <span key={`c${i}`} className="skyr-crackle" style={v({ "--a": `${r() * 360}deg`, "--r": `${6 + r() * 10}vmin`, "--cd": `${0.7 + r() * 0.6}s` })} />
                ))}
              </div>
            );
          })}
          <div className="skyr-city" />
          <div className="skyr-windows" />
        </>
      );
    case "sky-aurora":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#030817, #0c1a33 60%, #10263a)" }} />
          <Stars r={r} count={60} top={60} on />
          {[
            ["rgba(80,240,160,.8)", "6%", "0s"],
            ["rgba(170,110,240,.6)", "0%", "0.5s"],
            ["rgba(120,255,210,.55)", "14%", "1s"],
            ["rgba(255,120,190,.35)", "-4%", "1.6s"],
          ].map(([c, top, d], i) => (
            <div key={i} className="skyr-band" style={v({ "--c1": c, top, "--d": d })} />
          ))}
          <div className="skyr-mountains" />
          <div className="skyr-lake">
            <div className="skyr-band skyr-band-mirror" style={v({ "--c1": "rgba(80,240,160,.5)", top: "-20%", "--d": "0s" })} />
          </div>
        </>
      );
    case "sky-rainbow":
      return (
        <>
          <div className="skyr-fill skyr-clearing" />
          <div className="skyr-shower">
            <div className="skyr-rain" />
            <Clouds r={r} count={6} color="#8d96a8" top={20} dark />
          </div>
          <div className="skyr-sun skyr-sun-high" />
          <div className="skyr-rainbow" />
          <Clouds r={r} count={4} color="#ffffff" top={35} />
          {n(10).map((i) => (
            <span key={i} className="skyr-glint" style={v({ left: `${15 + r() * 70}%`, top: `${25 + r() * 35}%`, "--d": `${2.4 + r() * 2}s` })} />
          ))}
          <Hills colors={["#7fb08a", "#5c9468", "#3f7a4e"]} />
        </>
      );
    case "sky-snow":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#8e9db5, #c4cfdd 70%, #dde4ec)" }} />
          <Clouds r={r} count={5} color="#eef2f6" top={15} />
          {n(90).map((i) => {
            const s = 2 + r() * 6;
            return <span key={i} className="skyr-flake" style={v({ left: `${r() * 104 - 2}%`, width: s, height: s, "--d": `${r() * 3}s`, "--t": `${2.6 + r() * 2.4}s`, "--sway": `${-20 + r() * 40}px`, opacity: 0.6 + s / 16 })} />;
          })}
          <Trees color="#5f7389" h={14} />
          <div className="skyr-drift" />
        </>
      );
    case "sky-whirlwind":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#c9b27c, #e2c99a 60%, #b99560)" }} />
          <div className="skyr-vortex" />
          {n(36).map((i) => (
            <span key={i} className={i % 6 === 0 ? "skyr-paper" : "skyr-leaf"} style={v({ "--c": ["#c2552f", "#e39a3c", "#a8742b", "#7a8a3a", "#d4703a"][i % 5], "--d": `${r() * 2.2}s`, "--y": `${10 + r() * 70}%`, "--spin": `${360 + r() * 720}deg`, "--loop": `${-15 + r() * 30}vh` })} />
          ))}
          <Hills colors={["#9c7a4c", "#7d5e38"]} low />
        </>
      );
    case "sky-saturn":
      return (
        <>
          <div className="skyr-fill" style={{ background: "radial-gradient(circle at 70% 30%, #1b1640, #07081a 60%)" }} />
          <Stars r={r} count={90} on />
          <div className="skyr-saturn">
            <div className="skyr-ring skyr-ring-back" />
            <div className="skyr-planet" />
            <div className="skyr-ring skyr-ring-front" />
          </div>
          {n(3).map((i) => (
            <span key={i} className="skyr-moonlet" style={v({ "--d": `${i * 0.5}s`, top: `${30 + i * 18}%` })} />
          ))}
        </>
      );
    case "sky-eclipse":
      return (
        <>
          <div className="skyr-fill skyr-eclipse-sky" />
          <Stars r={r} count={40} top={70} />
          <div className="skyr-corona" />
          <div className="skyr-esun" />
          <div className="skyr-emoon" />
          <div className="skyr-diamond" />
          <Hills colors={["#2a3050", "#161a30"]} low />
        </>
      );
    case "sky-ufo":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#060918, #131a3a 70%, #1d2440)" }} />
          <Stars r={r} count={50} on />
          <div className="skyr-ufo-fly">
            <div className="skyr-beam" />
            <div className="skyr-ufo">
              <div className="skyr-dome" />
              <div className="skyr-disc">
                {n(6).map((i) => (
                  <span key={i} className="skyr-ufo-light" style={v({ left: `${12 + i * 15}%`, "--d": `${i * 0.15}s` })} />
                ))}
              </div>
            </div>
          </div>
          <div className="skyr-abductee">🐄</div>
          <Trees color="#05070f" />
        </>
      );
    case "sky-love":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#ff9ab8, #ffc2b0 60%, #ffdcc2)" }} />
          <div className="skyr-bigheart">
            <svg viewBox="0 0 24 24">
              <path d={heart} fill="#fff" opacity="0.85" />
            </svg>
          </div>
          {n(28).map((i) => {
            const s = 14 + r() * 30;
            return (
              <svg key={i} className="skyr-heart" style={v({ left: `${r() * 100}%`, width: s, "--d": `${r() * 3}s`, "--sway": `${-30 + r() * 60}px` })} viewBox="0 0 24 24">
                <path d={heart} fill={["#ff4f7d", "#ff7aa2", "#ffffff", "#e8436b"][i % 4]} />
              </svg>
            );
          })}
          {n(12).map((i) => (
            <span key={i} className="skyr-glint" style={v({ left: `${r() * 100}%`, top: `${r() * 80}%`, "--d": `${r() * 4}s` })} />
          ))}
        </>
      );
    case "sky-confetti":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#fff2d6, #ffe0ec)" }} />
          {n(110).map((i) => {
            const left = i % 2 === 0;
            return (
              <span
                key={i}
                className="skyr-confetti"
                style={v({
                  [left ? "left" : "right"]: "-2%",
                  "--c": ["#ff5a5a", "#ffd34a", "#4ab0ff", "#62d38a", "#c08aff", "#ff8ad8"][i % 6],
                  "--dx": `${(left ? 1 : -1) * (20 + r() * 60)}vw`,
                  "--up": `${-(40 + r() * 50)}vh`,
                  "--spin": `${360 + r() * 1080}deg`,
                  "--d": `${(i % 3) * 0.6 + r() * 0.3}s`,
                  width: 5 + r() * 6,
                  height: 8 + r() * 8,
                })}
              />
            );
          })}
        </>
      );
    case "sky-fuming":
      return (
        <>
          <div className="skyr-fill skyr-fume-sky" />
          {n(6).map((i) => (
            <div key={i} className="skyr-plume" style={v({ "--d": `${i * 0.5}s`, "--x": `${-8 + r() * 16}%` })} />
          ))}
          <div className="skyr-volcano" />
          <div className="skyr-lava" />
          {n(16).map((i) => (
            <span key={i} className="skyr-ember-big" style={v({ "--d": `${0.4 + r() * 3}s`, "--dx": `${-30 + r() * 60}vw`, "--up": `${-(20 + r() * 35)}vh` })} />
          ))}
          {n(50).map((i) => (
            <span key={i} className="skyr-ash" style={v({ left: `${r() * 100}%`, "--d": `${r() * 3.5}s`, "--t": `${3 + r() * 2}s` })} />
          ))}
          <div className="skyr-heatwave" />
        </>
      );
    case "sky-drizzle":
      return (
        <div className={"skyr-oneside " + (side === "mine" ? "skyr-right" : "skyr-left")}>
          <div className="skyr-fill" style={{ background: "linear-gradient(#5d6676, #8c94a2)" }} />
          <div className="skyr-raincloud" />
          <div className="skyr-rain skyr-rain-soft" />
          {n(10).map((i) => (
            <span key={i} className="skyr-splash" style={v({ left: `${r() * 100}%`, bottom: `${r() * 6}%`, "--d": `${r() * 0.8}s` })} />
          ))}
        </div>
      );
    case "sky-heat":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#ff9d3c, #ffc861 45%, #ffe39a 75%, #f2c27a)" }} />
          <div className="skyr-bigsun" />
          <div className="skyr-rays skyr-rays-hot" />
          {n(7).map((i) => (
            <div key={i} className="skyr-shimmer" style={v({ bottom: `${4 + i * 7}%`, "--d": `${i * 0.25}s` })} />
          ))}
          <div className="skyr-desert" />
          <div className="skyr-mirage" />
        </>
      );
    case "sky-bigfoot":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#2a2148, #5b3a5e 50%, #b8664e 85%, #e19a5a)" }} />
          <div className="skyr-moon skyr-moon-full" />
          <Hills colors={["#3a2a4a"]} />
          <div className="skyr-squatch">
            <svg viewBox="0 0 60 80" className="skyr-squatch-body">
              <path d={foot} fill="#120c14" />
              <circle cx="33.5" cy="7" r="1.1" fill="#ffcf5a" className="skyr-eyes" />
            </svg>
          </div>
          <Trees color="#120c14" h={20} />
          {n(10).map((i) => (
            <span key={i} className="skyr-firefly" style={v({ left: `${r() * 100}%`, bottom: `${8 + r() * 14}%`, "--d": `${1 + r() * 3}s` })} />
          ))}
        </>
      );
    case "sky-bats":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#1a1030, #3b2050 55%, #8a4a5e 90%)" }} />
          <div className="skyr-moon skyr-moon-full skyr-moon-big" />
          {n(40).map((i) => {
            const s = 14 + r() * 26;
            return (
              <svg key={i} className="skyr-bat" style={v({ width: s, "--d": `${r() * 2.6}s`, "--y0": `${70 + r() * 25}vh`, "--y1": `${r() * 40}vh`, "--t": `${2.2 + r() * 1.6}s` })} viewBox="0 0 22 10">
                <path d={bat} fill="#0d0814" />
              </svg>
            );
          })}
          <Trees color="#0d0814" h={14} />
        </>
      );
    default:
      return null;
  }
}
