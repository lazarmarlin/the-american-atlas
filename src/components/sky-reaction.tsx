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

/** What it says when both of you sent the same one, within 10 seconds of each other. */
const DOUBLE_SAYS: Record<string, string> = { "sky-rainbow": "Double rainbow!", "sky-fireworks": "Grand finale!", "sky-bigfoot": "The whole family!" };

export function SkyReaction({ id, play, side = "mine", double = false, onDone }: { id: string; play: number; side?: "mine" | "theirs"; double?: boolean; onDone: () => void }) {
  useEffect(() => {
    void import("@/lib/sfx").then((m) => m.skySound(id));
    const t = window.setTimeout(onDone, SKY_REACTION_MS);
    return () => window.clearTimeout(t);
    // Once per play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, play]);
  const scene = useMemo(() => drawScene(id, rand(play * 7919 + id.length * 31), side, double), [id, play, side, double]);
  return (
    <div key={play} aria-hidden data-testid="sky-reaction" data-kind={id} data-double={double ? "" : undefined} className={`skyr skyr-s-${id.slice(4)} pointer-events-none absolute inset-0 -z-10 overflow-hidden`}>
      {scene}
      {double ? <span className="skyr-double-stamp">{DOUBLE_SAYS[id] ?? "Both of you!"}</span> : null}
    </div>
  );
}

function drawScene(id: string, r: () => number, side: "mine" | "theirs", double: boolean): ReactNode {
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
          <div className="skyr-earth" />
          <div className="skyr-moonpass" />
          <div className="skyr-galaxy">
            <img src="/sky-art/sky-galaxy.webp" alt="" className="skyr-galaxy-img" />
          </div>
        </>
      );
    case "sky-fireworks":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#08071a, #1a1640 70%, #2c2148)" }} />
          <div className="skyr-smoke" />
          {n(double ? 18 : 8).map((k) => {
            const c = ["#ff5a5a", "#ffd34a", "#6ad7ff", "#ff8ad8", "#9dff7a", "#ffffff", "#ffa24a", "#c08aff"][k % 8]!;
            // A finale: twice as many, the last ones all at once.
            const at = double ? (k < 10 ? 0.3 + k * 0.32 : 3.6 + (k - 10) * 0.06) : 0.3 + k * 0.55;
            return (
              <div key={k} className="skyr-burst" style={v({ left: `${10 + r() * 80}%`, top: `${10 + r() * 42}%`, "--c": c, "--d": `${at}s`, "--size": `${12 + r() * 10}vmin` })}>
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
          {double ? <div className="skyr-rainbow skyr-rainbow-2" /> : null}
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
            <img src="/sky-art/sky-saturn.webp" alt="" className="skyr-img" />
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
              <img src="/sky-art/sky-ufo.webp" alt="" className="skyr-img" />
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
          <img src="/sky-art/sky-volcano.webp" alt="" className="skyr-volcano" />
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
      // Your own little raincloud, over your side of the chat: gloom, a sagging cloud that rumbles, rain you can
      // see drop by drop, and puddles rippling at the bottom.
      return (
        <div className={"skyr-oneside " + (side === "mine" ? "skyr-right" : "skyr-left")}>
          <div className="skyr-fill skyr-gloom" />
          <div className="skyr-mycloud">
            <span className="skyr-mycloud-base" />
            {n(6).map((i) => (
              <span key={i} className="skyr-mycloud-puff" style={v({ left: `${-2 + i * 16}%`, width: `${30 + ((i * 7) % 3) * 7}%`, top: `${[16, 0, 10, -4, 8, 18][i]}%`, "--c": i % 2 ? "#5d6676" : "#687182" })} />
            ))}
            <span className="skyr-mycloud-glow" />
          </div>
          {n(72).map((i) => (
            <span key={i} className="skyr-drop" style={v({ left: `${4 + r() * 92}%`, "--d": `${r() * 1.2}s`, "--t": `${0.55 + r() * 0.35}s`, height: `${12 + r() * 16}px`, opacity: 0.55 + r() * 0.45 })} />
          ))}
          <div className="skyr-puddle" />
          {n(12).map((i) => (
            <span key={i} className="skyr-ripple" style={v({ left: `${6 + r() * 88}%`, bottom: `${1 + r() * 6}%`, "--d": `${0.6 + r() * 1.4}s` })} />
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
            <div className="skyr-squatch-body">
              <img src="/sky-art/sky-bigfoot-walk.webp" alt="" className="skyr-img" />
              <span className="skyr-eyes" />
            </div>
          </div>
          {double
            ? [0.7, 1.25].map((d) => (
                <div key={d} className="skyr-squatch skyr-squatch-kid" style={{ animationDelay: `${d}s` }}>
                  <div className="skyr-squatch-body" style={{ animationDelay: `${d / 3}s` }}>
                    <img src="/sky-art/sky-bigfoot-walk.webp" alt="" className="skyr-img" />
                  </div>
                </div>
              ))
            : null}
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
              <img key={i} src="/sky-art/sky-bat.webp" alt="" className="skyr-bat" style={v({ width: s, "--d": `${r() * 2.6}s`, "--y0": `${70 + r() * 25}vh`, "--y1": `${r() * 40}vh`, "--t": `${2.2 + r() * 1.6}s` })} />
            );
          })}
          <Trees color="#0d0814" h={14} />
        </>
      );
    case "sky-tumbleweed":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#e7b98a, #f2d2a2 55%, #f6dfb6)" }} />
          <div className="skyr-haze" />
          {n(9).map((i) => (
            <span key={i} className="skyr-dust" style={v({ top: `${52 + r() * 30}%`, "--d": `${r() * 2.5}s`, width: `${20 + r() * 30}%` })} />
          ))}
          <div className="skyr-desert" />
          <div className="skyr-tumble">
            <svg className="skyr-tumble-ball" viewBox="0 0 60 60">
              {n(14).map((i) => (
                <ellipse key={i} cx="30" cy="30" rx={10 + ((i * 7) % 18)} ry={7 + ((i * 5) % 15)} transform={`rotate(${i * 26} 30 30)`} fill="none" stroke={i % 3 ? "#8a6a3c" : "#6e5230"} strokeWidth="1.6" />
              ))}
            </svg>
          </div>
        </>
      );
    case "sky-mindblown":
      return (
        <>
          <div className="skyr-fill" style={{ background: "radial-gradient(circle at 50% 42%, #2a1d4a, #0c0a1e 60%, #05040e)" }} />
          <Stars r={r} count={50} top={100} on />
          <div className="skyr-nova" />
          <div className="skyr-nova-ring" />
          <div className="skyr-nova-ring" style={v({ "--d": "2.45s" })} />
          {n(36).map((i) => (
            <span key={i} className="skyr-nova-bit" style={v({ "--a": `${(i / 36) * 360 + r() * 10}deg`, "--r": `${30 + r() * 40}vmax`, "--c": ["#fff3c4", "#ffb36b", "#9fd8ff", "#ff8ad0"][i % 4] })} />
          ))}
          <div className="skyr-flash" style={v({ "--d": "2.2s" })} />
        </>
      );
    case "sky-wish":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#060a1e, #14204a 60%, #2a3466)" }} />
          <Stars r={r} count={80} top={80} on />
          <span className="skyr-wishstar" />
          <p className="skyr-wishword">make a wish</p>
          <Hills colors={["#121a3a", "#0a1028"]} low />
        </>
      );
    case "sky-thinking": {
      // A heart drawn in stars, joined up, then they drift apart.
      const pts = n(14).map((i) => {
        const t = (i / 14) * Math.PI * 2;
        return [50 + 2.1 * 16 * Math.sin(t) ** 3, 40 - 2.1 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))] as const;
      });
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#0d0a24, #2a1b4a 60%, #4a2a5e)" }} />
          <Stars r={r} count={40} top={100} on />
          <div className="skyr-heartbox">
            <svg viewBox="0 0 100 100" className="skyr-constellation">
              <polygon points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="rgba(255,214,240,.8)" strokeWidth="0.6" pathLength={100} className="skyr-const-line" />
            </svg>
            {pts.map(([x, y], i) => (
              <span key={i} className="skyr-const-star" style={v({ left: `${x}%`, top: `${y}%`, "--d": `${0.25 + i * 0.09}s`, "--dx": `${(x - 50) * 1.4}vmin`, "--dy": `${(y - 50) * 1.4}vmin` })} />
            ))}
          </div>
        </>
      );
    }
    case "sky-highfive":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#0a1030, #23306a 65%, #48407a)" }} />
          <Stars r={r} count={50} top={70} on />
          <span className="skyr-five skyr-five-l" />
          <span className="skyr-five skyr-five-r" />
          <div className="skyr-five-hit">
            <span className="skyr-pop" />
            {n(28).map((i) => (
              <span key={i} className="skyr-spark" style={v({ "--a": `${(i / 28) * 360}deg`, "--c": i % 2 ? "#ffe27a" : "#9fe0ff" })} />
            ))}
          </div>
          <div className="skyr-flash skyr-flash-sky" style={v({ "--d": "1.35s" })} />
          <Hills colors={["#1a1f45", "#0e1230"]} low />
        </>
      );
    case "sky-laugh":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#0e1236, #2a2c66 70%, #3e3a72)" }} />
          {n(26).map((i) => {
            const s = 2 + r() * 3;
            return <span key={i} className="skyr-star skyr-star-on skyr-giggle" style={v({ left: `${r() * 100}%`, top: `${r() * 70}%`, width: s, height: s, "--gd": `${r() * 0.4}s` })} />;
          })}
          <svg className="skyr-laughmoon" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="46" fill="#f6eab0" />
            <circle cx="30" cy="34" r="6" fill="#e6d48e" />
            <circle cx="70" cy="66" r="8" fill="#e6d48e" />
            <path d="M28 42 Q35 34 42 42 M58 42 Q65 34 72 42" fill="none" stroke="#5a4a24" strokeWidth="4" strokeLinecap="round" />
            <path d="M30 56 Q50 82 70 56 Z" fill="#7a3a2a" stroke="#5a4a24" strokeWidth="3" strokeLinejoin="round" />
            <path d="M24 46 Q20 54 24 58 M76 46 Q80 54 76 58" fill="none" stroke="#7fc8ff" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
          <Hills colors={["#1c1f4a", "#10123a"]} low />
        </>
      );
    case "sky-sigh":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#4a5468, #7c8698 60%, #9aa2ae)" }} />
          <div className="skyr-town" />
          {n(22).map((i) => (
            <span key={i} className="skyr-townlight" style={v({ left: `${3 + ((i * 41) % 94)}%`, bottom: `${3 + ((i * 17) % 9)}%`, "--d": `${1 + i * 0.16}s` })} />
          ))}
          {n(5).map((i) => (
            <div key={i} className="skyr-fog" style={v({ bottom: `${-6 + i * 11}%`, "--d": `${i * 0.35}s`, "--t": `${3.4 + i * 0.3}s` })} />
          ))}
        </>
      );
    case "sky-birthday":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#7cc4f2, #b8e2fa 70%, #e8f6ff)" }} />
          <Clouds r={r} count={4} color="#ffffff" top={40} />
          {n(14).map((i) => {
            const c = ["#ff5a6e", "#ffd34a", "#4ab0ff", "#62d38a", "#c08aff", "#ff9a4a"][i % 6]!;
            const pop = i === 6;
            return (
              <div key={i} className={"skyr-balloon" + (pop ? " skyr-balloon-pop" : "")} style={v({ left: `${4 + ((i * 37) % 90)}%`, "--d": `${(i % 5) * 0.35 + r() * 0.3}s`, "--t": `${3.6 + r() * 1.4}s`, "--sw": `${-14 + r() * 28}px`, width: `${9 + r() * 4}vmin` })}>
                <svg viewBox="0 0 40 70" className="skyr-balloon-svg">
                  <path d="M20 2 C8 2 2 12 2 22 C2 34 12 44 20 48 C28 44 38 34 38 22 C38 12 32 2 20 2 Z" fill={c} />
                  <ellipse cx="13" cy="16" rx="4" ry="7" fill="rgba(255,255,255,.45)" />
                  <path d="M17 48 L23 48 L20 52 Z" fill={c} />
                  <path d="M20 52 Q16 58 21 63 Q25 67 20 70" fill="none" stroke="#6a6a6a" strokeWidth="0.8" />
                </svg>
                {pop ? (
                  <span className="skyr-balloon-bang">
                    {n(10).map((k) => (
                      <span key={k} className="skyr-spark" style={v({ "--a": `${k * 36}deg`, "--c": c })} />
                    ))}
                  </span>
                ) : null}
              </div>
            );
          })}
          <Hills colors={["#8fcf8a", "#6bb56a"]} low />
        </>
      );
    case "sky-blossoms":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#cfe6f7, #f3dcea 70%, #fbe8ef)" }} />
          <svg className="skyr-branch" viewBox="0 0 200 120">
            <path d="M-10 10 Q60 30 110 22 Q150 16 190 40 M60 26 Q80 50 120 58 M110 22 Q130 0 160 -4" fill="none" stroke="#4a2e2a" strokeWidth="5" strokeLinecap="round" />
            {n(26).map((i) => (
              <circle key={i} cx={(i * 53) % 190} cy={10 + ((i * 29) % 52)} r={3 + (i % 3)} fill={i % 3 ? "#ffc2d6" : "#ff9fbf"} />
            ))}
          </svg>
          {n(60).map((i) => (
            <span key={i} className="skyr-petal" style={v({ left: `${-10 + r() * 80}%`, top: `${-10 + r() * 40}%`, "--d": `${r() * 3.2}s`, "--t": `${2.4 + r() * 1.6}s`, "--dx": `${40 + r() * 60}vw`, "--dy": `${50 + r() * 50}vh`, "--spin": `${180 + r() * 540}deg`, "--c": r() > 0.5 ? "#ffc2d6" : "#ffdbe7" })} />
          ))}
          <Hills colors={["#b8d6a6", "#9cc48a"]} low />
        </>
      );
    case "sky-lanterns":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#0c0a26, #2e1c4a 55%, #7a3a4a 85%, #c4664a)" }} />
          <Stars r={r} count={40} top={50} on />
          {n(22).map((i) => {
            const s = 4 + r() * 6;
            return <span key={i} className="skyr-lantern" style={v({ left: `${r() * 96}%`, width: `${s}vmin`, height: `${s * 1.25}vmin`, "--d": `${r() * 2.4}s`, "--t": `${4 + r() * 2}s`, "--up": `${-(55 + r() * 45)}vh`, "--sw": `${-20 + r() * 40}px` })} />;
          })}
          <div className="skyr-town skyr-town-night" />
          <div className="skyr-windows" />
        </>
      );
    case "sky-onmyway":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#26305a, #6a5a8a 45%, #e8946a 80%, #f6c07a)" }} />
          <Stars r={r} count={20} top={30} on />
          <Hills colors={["#3e3a5e"]} />
          <div className="skyr-road" />
          <div className="skyr-car">
            <span className="skyr-car-beam" />
            <svg viewBox="0 0 80 32" className="skyr-car-body">
              <path d="M4 22 L8 14 L22 12 L32 4 L56 4 L66 12 L76 15 L76 24 L4 24 Z" fill="#161420" />
              <circle cx="20" cy="25" r="6" fill="#0c0a12" />
              <circle cx="62" cy="25" r="6" fill="#0c0a12" />
              <rect x="34" y="7" width="10" height="6" fill="#f4c46a" opacity=".55" />
              <rect x="47" y="7" width="8" height="6" fill="#f4c46a" opacity=".55" />
              <circle cx="75" cy="17" r="2.2" fill="#fff6c8" />
              <rect x="3" y="16" width="3" height="3" fill="#ff3a2a" />
            </svg>
            {n(6).map((i) => (
              <span key={i} className="skyr-carpuff" style={v({ "--d": `${i * 0.18}s` })} />
            ))}
          </div>
          <Trees color="#1a1630" h={10} />
        </>
      );
    case "sky-balloons":
      return (
        <>
          <div className="skyr-fill skyr-dawn" />
          <div className="skyr-glow" />
          <Clouds r={r} count={4} color="#ffd9b8" top={40} />
          {n(5).map((i) => {
            const c = [["#e2483a", "#f6c445"], ["#3a7ae2", "#ffffff"], ["#5cb85c", "#f6e445"], ["#b84ae2", "#f69a45"], ["#e2a23a", "#2a5aa2"]][i]!;
            return (
              <div key={i} className="skyr-hab" style={v({ left: `${6 + i * 19 + r() * 6}%`, bottom: `${8 + r() * 30}%`, width: `${(i % 2 ? 11 : 16) + r() * 5}vmin`, "--d": `${i * 0.3}s`, "--up": `${-(14 + r() * 18)}vh`, "--dx": `${4 + r() * 8}vw` })}>
                <svg viewBox="0 0 60 84">
                  <path d="M30 2 C12 2 2 16 2 30 C2 44 14 54 20 62 L40 62 C46 54 58 44 58 30 C58 16 48 2 30 2 Z" fill={c[0]} />
                  <path d="M30 2 C22 2 18 16 18 30 C18 44 22 54 24 62 L36 62 C38 54 42 44 42 30 C42 16 38 2 30 2 Z" fill={c[1]} />
                  <path d="M30 2 C27 2 26 16 26 30 C26 44 28 54 28 62 L32 62 C32 54 34 44 34 30 C34 16 33 2 30 2 Z" fill={c[0]} />
                  <path d="M21 62 L25 72 M39 62 L35 72" stroke="#5a3a1a" strokeWidth="1" />
                  <rect x="24" y="72" width="12" height="9" rx="1.5" fill="#8a5a2a" />
                  <ellipse className="skyr-burner" cx="30" cy="66" rx="3" ry="4" fill="#ffd36a" />
                </svg>
              </div>
            );
          })}
          <Hills colors={["#c08a7a", "#8a5a6a", "#5a3a52"]} />
        </>
      );
    case "sky-mothman":
      return (
        <>
          <div className="skyr-fill" style={{ background: "radial-gradient(circle at 50% 40%, #6a6a82 0, #34344a 22%, #12121e 52%, #05050c)" }} />
          <div className="skyr-mothmoon" />
          <Stars r={r} count={20} top={60} on />
          <div className="skyr-bridge" />
          <div className="skyr-moth">
            <svg viewBox="0 0 200 110" className="skyr-moth-wings">
              <path d="M100 30 C80 0 30 -6 6 20 C-4 34 20 56 46 58 C30 70 34 96 58 100 C80 102 94 80 100 62 C106 80 120 102 142 100 C166 96 170 70 154 58 C180 56 204 34 194 20 C170 -6 120 0 100 30 Z" fill="#0a090f" />
              <ellipse cx="100" cy="56" rx="9" ry="30" fill="#0a090f" />
            </svg>
            <span className="skyr-moth-eye" style={{ left: "45%" }} />
            <span className="skyr-moth-eye" style={{ left: "53%" }} />
          </div>
          <div className="skyr-fog" style={v({ bottom: "-4%", "--d": "0s", "--t": "4.6s" })} />
          <div className="skyr-fog" style={v({ bottom: "8%", "--d": "0.6s", "--t": "4.8s" })} />
        </>
      );
    case "sky-jackalope":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#5a4a7a, #c48a7a 55%, #f2c48a 85%)" }} />
          <div className="skyr-bigsun skyr-sun-low" />
          <Hills colors={["#8a6a6a", "#6a4a4a"]} low />
          <div className="skyr-jack">
            <div className="skyr-jack-hop">
              <svg viewBox="0 0 80 64">
                {/* A hare, facing the way it runs, with a little pair of antlers. */}
                <g fill="#2a1c18">
                  <ellipse cx="36" cy="42" rx="21" ry="12" />
                  <circle cx="22" cy="44" r="12" />
                  <circle cx="12" cy="37" r="4" />
                  <path d="M48 36 C52 30 54 27 58 25 L64 32 C60 36 56 42 52 46 Z" />
                  <ellipse cx="62" cy="29" rx="9" ry="6.5" transform="rotate(-12 62 29)" />
                  <ellipse cx="54" cy="13" rx="2.8" ry="12" transform="rotate(-22 54 13)" />
                  <ellipse cx="58" cy="13" rx="2.6" ry="11" transform="rotate(-8 58 13)" />
                  <ellipse cx="22" cy="56" rx="11" ry="3" />
                  <rect x="47" y="48" width="4" height="10" rx="2" />
                </g>
                <path d="M63 24 L66 11 M65 17 L71 14 M66 11 L63 5 M66 11 L71 7" stroke="#2a1c18" strokeWidth="2" strokeLinecap="round" fill="none" />
                <circle className="skyr-jack-eye" cx="65" cy="28" r="1.5" fill="#fff4c4" />
              </svg>
            </div>
          </div>
          <Hills colors={["#3e2a2a"]} low />
        </>
      );
    case "sky-thunderbird":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#1a1e2e, #3a4258 55%, #5a6274)" }} />
          <Clouds r={r} count={7} color="#4a5268" top={30} dark />
          <div className="skyr-flash skyr-flash-sky" style={v({ "--d": "2.1s" })} />
          <div className="skyr-tbird">
            <svg viewBox="0 0 300 120" className="skyr-tbird-wings">
              <path d="M150 50 C130 36 96 20 60 18 C40 17 18 24 0 40 C20 38 34 42 44 48 C30 50 22 58 18 66 C36 58 52 58 66 62 C60 68 58 76 60 84 C76 72 96 66 118 66 L134 70 L140 110 L150 96 L160 110 L166 70 L182 66 C204 66 224 72 240 84 C242 76 240 68 234 62 C248 58 264 58 282 66 C278 58 270 50 256 48 C266 42 280 38 300 40 C282 24 260 17 240 18 C204 20 170 36 150 50 Z" fill="#0c0e16" />
              <path d="M150 50 L144 34 L150 26 L158 30 L162 40 Z" fill="#0c0e16" />
            </svg>
          </div>
          <Hills colors={["#262c3c", "#181c28"]} low />
        </>
      );
    default:
      return null;
  }
}
