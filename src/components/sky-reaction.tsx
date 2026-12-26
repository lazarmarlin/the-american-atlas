/**
 * Sky reactions: sent in a chat like a sticker (stickers.ts, set "sky"), they play across the chat's
 * background for a few seconds, for everyone there, then the chat's own wallpaper comes back.
 * Drawn with CSS and a little SVG (styles.css, .skyr-*); each has a sound (sfx.ts skySound).
 *
 * `side`: who sent it ("mine" on the right, "theirs" on the left), for the ones that only rain on
 * one side of the chat.
 */
import { useEffect, useMemo, type CSSProperties, type ReactNode } from "react";
import { drawMore } from "@/components/sky-scenes-more";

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
export const v = (o: Record<string, string | number | undefined>) => o as CSSProperties;
export const n = (k: number) => Array.from({ length: k }, (_, i) => i);

/** Rows of hills (or a ridge), back to front, in the given colors. */
export function Hills({ colors, low = false }: { colors: string[]; low?: boolean }) {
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
export function Trees({ color, h = 16 }: { color: string; h?: number }) {
  const pts: string[] = ["0% 100%"];
  for (let i = 0; i <= 40; i++) {
    const x = (i / 40) * 100;
    pts.push(`${x}% ${i % 2 ? 100 - (55 + ((i * 37) % 30)) : 100 - (10 + ((i * 13) % 12))}%`);
  }
  pts.push("100% 100%");
  return <div className="skyr-hill" style={{ background: color, height: `${h}%`, clipPath: `polygon(${pts.join(", ")})` }} />;
}
export function Stars({ r, count, top = 80, on = false }: { r: () => number; count: number; top?: number; on?: boolean }) {
  return (
    <>
      {n(count).map((i) => {
        const s = 1 + r() * 2.2;
        return <span key={i} className={"skyr-star" + (on ? " skyr-star-on" : "")} style={v({ left: `${r() * 100}%`, top: `${r() * top}%`, width: s, height: s, "--d": `${r() * 2.4}s`, "--tw": `${1.2 + r() * 1.8}s` })} />;
      })}
    </>
  );
}
/** Puffy clouds drifting across: round lobes on a flat base, lit from above (darker under, for storms). */
export function Clouds({ r, count, color, top = 30, dark = false }: { r: () => number; count: number; color: string; top?: number; dark?: boolean }) {
  return (
    <>
      {n(count).map((i) => {
        const w = 30 + r() * 36;
        const lobes = 4 + Math.floor(r() * 3);
        return (
          <div key={i} className={"skyr-cu" + (dark ? " skyr-cu-dark" : "")} style={v({ "--c": color, left: `${-22 + r() * 100}%`, top: `${r() * top}%`, width: `${w}vmin`, height: `${w * 0.3}vmin`, "--d": `${r() * 0.6}s`, "--x": `${8 + r() * 14}%` })}>
            {n(lobes).map((k) => {
              const t = (k + 0.5) / lobes;
              const s = 0.42 + Math.sin(t * Math.PI) * 0.5 + r() * 0.12;
              return <span key={k} className="skyr-cu-lobe" style={{ left: `${8 + t * 84}%`, width: `${s * 52}%`, bottom: `${4 + r() * 10}%` }} />;
            })}
            <span className="skyr-cu-base" />
          </div>
        );
      })}
    </>
  );
}

/** Rain you can see drop by drop: streaks of different lengths and speeds, near ones faster and brighter. */
export function Rain({ r, count = 90, tilt = 10, color = "205,218,248", speed = 0.5 }: { r: () => number; count?: number; tilt?: number; color?: string; speed?: number }) {
  return (
    <>
      {n(count).map((i) => {
        const z = r();
        return (
          <span
            key={i}
            className="skyr-rd"
            style={v({
              left: `${-8 + r() * 124}%`,
              height: `${10 + z * 26}px`,
              width: z > 0.75 ? 2 : 1,
              background: `linear-gradient(rgba(${color},0), rgba(${color},${0.3 + z * 0.55}))`,
              "--tilt": `${tilt}deg`,
              "--tx": `${-Math.tan((tilt * Math.PI) / 180) * 125}cqh`,
              "--t": `${speed * (1.5 - z * 0.7)}s`,
              "--d": `${-r() * 2}s`,
            })}
          />
        );
      })}
    </>
  );
}

/** A lightning bolt: a jagged main channel with forks, drawn fresh each time. */
export function Bolt({ r, left, at, h = 64, w = 30 }: { r: () => number; left: string; at: string; h?: number; w?: number }) {
  let x = 50;
  let y = 0;
  const main = ["M50 0"];
  const forks: string[] = [];
  while (y < 300) {
    y += 12 + r() * 22;
    x = Math.max(8, Math.min(92, x + (r() - 0.5) * 28));
    main.push(`L${x.toFixed(1)} ${Math.min(300, y).toFixed(1)}`);
    if (r() < 0.32 && y < 230) {
      let fx = x;
      let fy = y;
      const dir = r() < 0.5 ? -1 : 1;
      const f = [`M${fx.toFixed(1)} ${fy.toFixed(1)}`];
      for (let k = 0, m = 2 + Math.floor(r() * 4); k < m; k++) {
        fy += 8 + r() * 16;
        fx += dir * (5 + r() * 12);
        f.push(`L${fx.toFixed(1)} ${fy.toFixed(1)}`);
      }
      forks.push(f.join(" "));
    }
  }
  const d = main.join(" ");
  return (
    <svg className="skyr-bolt2" style={v({ left, "--d": at, height: `${h}%`, width: `${w}%` })} viewBox="0 0 100 300" preserveAspectRatio="none">
      <path d={d} fill="none" stroke="rgba(170,190,255,.45)" strokeWidth="9" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="skyr-bolt2-glow" />
      {forks.map((f, i) => (
        <path key={i} d={f} fill="none" stroke="#eef2ff" strokeWidth="1.3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      ))}
      <path d={d} fill="none" stroke="#fffdf2" strokeWidth="2.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * One firework shell: the rocket's trail up, a flash, then streaking sparks that slow, droop and fade.
 * peony: a full ball; ring: a crisp circle; willow: long gold strands that hang and fall.
 */
export function Shell({ r, left, top, at, c, kind = "peony", size = 1 }: { r: () => number; left: string; top: string; at: number; c: string; kind?: "peony" | "ring" | "willow"; size?: number }) {
  const count = kind === "ring" ? 30 : kind === "willow" ? 26 : 36;
  const life = kind === "willow" ? 2.8 : 1.7;
  const reach = (kind === "willow" ? 20 : 16) * size;
  return (
    <div className="skyr-shell" style={v({ left, top, "--d": `${at}s`, "--c": c })}>
      <span className="skyr-trail" />
      <span className="skyr-pop" />
      {n(count).map((i) => {
        const a = (i / count) * 360 + (kind === "ring" ? 0 : r() * 9);
        const dist = kind === "ring" ? reach : reach * (0.55 + r() * 0.45);
        return (
          <span key={i} className="skyr-fw" style={v({ "--life": `${life}s`, "--g": `${kind === "willow" ? 16 : 6}vmin` })}>
            <span className="skyr-fw-s" style={v({ "--a": `${a}deg`, "--dist": `${dist}vmin`, "--len": `${kind === "willow" ? 7 : 4 + r() * 3}vmin`, "--c": i % 5 === 0 && kind !== "willow" ? "#fff6d8" : c })} />
          </span>
        );
      })}
    </div>
  );
}
export const heart = "M12 21 C12 21 2 14 2 8 A5 5 0 0 1 12 6 A5 5 0 0 1 22 8 C22 14 12 21 12 21 Z";

/** What it says when both of you sent the same one, within 10 seconds of each other. */
const DOUBLE_SAYS: Record<string, string> = { "sky-rainbow": "Double rainbow!", "sky-fireworks": "Grand finale!", "sky-bigfoot": "The whole family!" };

/** `floor`: how much of the bottom is covered (the chat bar), so the scene's ground sits on top of it. */
export function SkyReaction({ id, play, side = "mine", double = false, floor = 0, onDone }: { id: string; play: number; side?: "mine" | "theirs"; double?: boolean; floor?: number; onDone: () => void }) {
  useEffect(() => {
    void import("@/lib/sfx").then((m) => m.skySound(id));
    const t = window.setTimeout(onDone, SKY_REACTION_MS);
    return () => window.clearTimeout(t);
    // Once per play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, play]);
  const scene = useMemo(() => drawScene(id, rand(play * 7919 + id.length * 31), side, double), [id, play, side, double]);
  return (
    <div key={play} aria-hidden data-testid="sky-reaction" data-kind={id} data-double={double ? "" : undefined} className={`skyr skyr-s-${id.slice(4)} pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden`} style={{ bottom: floor }}>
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
          <div className="skyr-fill" style={{ background: "linear-gradient(#0b0d17, #1c2032 45%, #2d3246 80%, #383c4e)" }} />
          <div className="skyr-flash skyr-flash-sky" style={v({ "--d": "1.15s" })} />
          <div className="skyr-flash skyr-flash-sky" style={v({ "--d": "2.75s" })} />
          <div className="skyr-flash skyr-flash-sky" style={v({ "--d": "4.1s" })} />
          <Clouds r={r} count={6} color="#3a3f54" top={18} dark />
          <Clouds r={r} count={5} color="#272b3c" top={6} dark />
          <Bolt r={r} left="34%" at="1.15s" h={70} />
          <Bolt r={r} left="2%" at="2.75s" h={52} w={26} />
          <Bolt r={r} left="60%" at="4.1s" h={60} w={28} />
          <Rain r={r} count={60} tilt={14} speed={0.7} color="160,175,215" />
          <Rain r={r} count={70} tilt={14} speed={0.42} />
          <Hills colors={["#1d2130", "#141722"]} low />
          {n(22).map((i) => (
            <span key={i} className="skyr-splash" style={v({ left: `${r() * 100}%`, bottom: `${r() * 9}%`, "--d": `${r() * 0.8}s` })} />
          ))}
          <div className="skyr-flash" style={v({ "--d": "1.15s" })} />
          <div className="skyr-flash" style={v({ "--d": "2.75s" })} />
          <div className="skyr-flash" style={v({ "--d": "4.1s" })} />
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
    case "sky-fireworks": {
      const COLORS = ["#ff5a5a", "#ffd34a", "#6ad7ff", "#ff8ad8", "#9dff7a", "#ffa24a", "#c08aff", "#ffffff"];
      const KINDS = ["peony", "ring", "willow", "peony", "peony", "ring", "peony", "willow"] as const;
      const count = double ? 16 : 8;
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#07061a, #17143c 70%, #2a1f46)" }} />
          <Stars r={r} count={30} top={60} on />
          <div className="skyr-smoke" />
          {n(count).map((k) => {
            // A finale: twice as many, the last ones all at once.
            const at = double ? (k < 9 ? 0.3 + k * 0.34 : 3.4 + (k - 9) * 0.08) : 0.3 + k * 0.52;
            const kind = KINDS[k % KINDS.length]!;
            return <Shell key={k} r={r} left={`${12 + r() * 76}%`} top={`${10 + r() * 38}%`} at={at} c={kind === "willow" ? "#ffcf6a" : COLORS[k % COLORS.length]!} kind={kind} size={0.8 + r() * 0.5} />;
          })}
          <div className="skyr-city" />
          <div className="skyr-windows" />
        </>
      );
    }
    case "sky-aurora": {
      // Curtains of light with fine vertical rays, waving; the lake below catches them.
      const tag = `au${Math.floor(r() * 1e9)}`;
      const curtain = (k: number, base: number, amp: number) => {
        const pts = n(21).map((i) => {
          const x = i * 10;
          const y = base + Math.sin(i * 0.7 + k * 2) * amp + Math.sin(i * 0.31 + k) * amp * 0.6;
          return [x, y] as const;
        });
        const top = pts.map(([x, y]) => `${x},${(y - 34 - Math.cos(x * 0.05 + k) * 6).toFixed(1)}`);
        const bottom = [...pts].reverse().map(([x, y]) => `${x},${y.toFixed(1)}`);
        return `M${top.join(" L")} L${bottom.join(" L")} Z`;
      };
      const layers = [
        { c1: "#58f5b0", c2: "#2ad98a", base: 46, amp: 6, d: "0s", o: 0.9 },
        { c1: "#b685ff", c2: "#58f5c0", base: 36, amp: 8, d: "0.6s", o: 0.65 },
        { c1: "#7dffd6", c2: "#40e0a0", base: 58, amp: 5, d: "1.1s", o: 0.55 },
        { c1: "#ff8ac8", c2: "#b685ff", base: 28, amp: 7, d: "1.7s", o: 0.35 },
      ];
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#020713, #0a1730 60%, #0f2538)" }} />
          <Stars r={r} count={70} top={62} on />
          <svg className="skyr-aurora2" viewBox="0 0 200 100" preserveAspectRatio="none">
            <defs>
              <pattern id={`${tag}-rays`} width="2.4" height="100" patternUnits="userSpaceOnUse">
                <rect width="1.1" height="100" fill="#fff" />
                <rect x="1.1" width="1.3" height="100" fill="#fff" opacity=".35" />
                <animateTransform attributeName="patternTransform" type="translate" from="0 0" to="2.4 0" dur="0.9s" repeatCount="indefinite" />
              </pattern>
              <mask id={`${tag}-m`}>
                <rect width="200" height="100" fill={`url(#${tag}-rays)`} />
              </mask>
              {layers.map((l, i) => (
                <linearGradient key={i} id={`${tag}-g${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={l.c1} stopOpacity="0" />
                  <stop offset="0.55" stopColor={l.c1} stopOpacity=".55" />
                  <stop offset="0.92" stopColor={l.c2} stopOpacity="1" />
                  <stop offset="1" stopColor={l.c2} stopOpacity="0" />
                </linearGradient>
              ))}
            </defs>
            {layers.map((l, i) => (
              <g key={i} className="skyr-curtain" style={v({ "--d": l.d, opacity: l.o })}>
                <path d={curtain(i, l.base, l.amp)} fill={`url(#${tag}-g${i})`} mask={`url(#${tag}-m)`} />
                <path d={curtain(i, l.base, l.amp)} fill={`url(#${tag}-g${i})`} opacity=".35" className="skyr-curtain-glow" />
              </g>
            ))}
          </svg>
          <div className="skyr-mountains" />
          <div className="skyr-lake">
            <svg className="skyr-aurora2 skyr-aurora2-mirror" viewBox="0 0 200 100" preserveAspectRatio="none">
              {layers.slice(0, 2).map((l, i) => (
                <path key={i} d={curtain(i, l.base, l.amp)} fill={`url(#${tag}-g${i})`} opacity=".5" />
              ))}
            </svg>
          </div>
        </>
      );
    }
    case "sky-rainbow":
      return (
        <>
          <div className="skyr-fill skyr-clearing" />
          <div className="skyr-shower">
            <Rain r={r} count={70} tilt={8} speed={0.55} color="225,232,245" />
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
      // A funnel of spinning rings that sways across the field, pulling leaves and paper round it.
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#a99572, #cdb68a 55%, #b99560)" }} />
          <Clouds r={r} count={4} color="#9c8a6a" top={12} dark />
          <Hills colors={["#9c7a4c", "#7d5e38"]} low />
          <div className="skyr-funnel">
            {n(13).map((i) => {
              const t = i / 12;
              return <span key={i} className="skyr-funnel-ring" style={v({ top: `${t * 92}%`, width: `${100 - t * 82}%`, "--sp": `${0.5 + t * 0.4}s`, "--o": `${0.55 - t * 0.2}`, "--x": `${Math.sin(i * 0.9) * 6}%` })} />;
            })}
            <span className="skyr-funnel-dust" />
          </div>
          {n(30).map((i) => (
            <span key={i} className="skyr-orbit" style={v({ "--y": `${20 + r() * 62}%`, "--d": `${-r() * 1.2}s`, "--sp": `${0.8 + r() * 0.7}s`, "--rx": `${8 + r() * 16}vmin` })}>
              <span className={i % 6 === 0 ? "skyr-paper" : "skyr-leaf"} style={v({ "--c": ["#c2552f", "#e39a3c", "#a8742b", "#7a8a3a", "#d4703a"][i % 5], animation: "none", left: 0, top: 0 })} />
            </span>
          ))}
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
      // Two cannons fire from the bottom corners; the pieces flutter as they fall, with curly streamers.
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#fff2d6, #ffe0ec)" }} />
          {n(120).map((i) => {
            const fromLeft = i % 2 === 0;
            const wave = Math.floor(i / 40);
            return (
              <span
                key={i}
                className="skyr-cf"
                style={v({
                  left: fromLeft ? "4%" : "96%",
                  "--dx": `${(fromLeft ? 1 : -1) * (10 + r() * 70)}cqw`,
                  "--up": `${-(45 + r() * 45)}cqh`,
                  "--d": `${0.15 + wave * 1.1 + r() * 0.25}s`,
                  "--t": `${2.6 + r() * 1.4}s`,
                })}
              >
                <span
                  className="skyr-cf-bit"
                  style={v({
                    background: ["#ff5a5a", "#ffd34a", "#4ab0ff", "#62d38a", "#c08aff", "#ff8ad8"][i % 6],
                    width: 6 + r() * 6,
                    height: i % 7 === 0 ? 6 + r() * 4 : 10 + r() * 8,
                    borderRadius: i % 7 === 0 ? "50%" : 1,
                    "--f": `${0.4 + r() * 0.5}s`,
                    "--ax": `${r().toFixed(2)},${r().toFixed(2)},${(0.3 + r() * 0.7).toFixed(2)}`,
                  })}
                />
              </span>
            );
          })}
          {n(10).map((i) => (
            <svg key={`s${i}`} className="skyr-streamer" viewBox="0 0 20 120" style={v({ left: `${5 + i * 9.5 + r() * 4}%`, "--d": `${0.6 + r() * 1.6}s`, "--t": `${3.4 + r() * 1.2}s`, "--sw": `${-14 + r() * 28}deg` })}>
              <path d="M10 0 C20 10 0 20 10 30 C20 40 0 50 10 60 C20 70 0 80 10 90 C20 100 0 110 10 120" fill="none" stroke={["#ff5a5a", "#ffd34a", "#4ab0ff", "#62d38a", "#c08aff"][i % 5]} strokeWidth="3.4" strokeLinecap="round" />
            </svg>
          ))}
          {[4, 96].map((x, k) => (
            <span key={x} className="skyr-cannon-puff" style={v({ left: `${x}%`, "--d": "0.15s" })} data-side={k} />
          ))}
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
            <span key={i} className="skyr-ember-big" style={v({ "--d": `${0.4 + r() * 3}s`, "--dx": `${-30 + r() * 60}cqw`, "--up": `${-(20 + r() * 35)}cqh` })} />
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
              <img key={i} src="/sky-art/sky-bat.webp" alt="" className="skyr-bat" style={v({ width: s, "--d": `${r() * 2.6}s`, "--y0": `${70 + r() * 25}cqh`, "--y1": `${r() * 40}cqh`, "--t": `${2.2 + r() * 1.6}s` })} />
            );
          })}
          <Trees color="#0d0814" h={14} />
        </>
      );
    case "sky-tumbleweed": {
      // Nothing out here but wind: a big tumbleweed bounds through, kicking up dust, past the saguaros.
      const weed = (k: number) =>
        n(46).map((i) => {
          // Arcs round the ball at different sizes and tilts, plus a few twigs through the middle.
          if (i % 6 === 5) {
            const a = r() * Math.PI;
            const l = 14 + r() * 12;
            return <path key={`${k}-${i}`} d={`M${(30 - Math.cos(a) * l).toFixed(1)} ${(30 - Math.sin(a) * l).toFixed(1)} L${(30 + Math.cos(a) * l).toFixed(1)} ${(30 + Math.sin(a) * l).toFixed(1)}`} stroke="#5e4428" strokeWidth={1.2} strokeLinecap="round" />;
          }
          const rx = 10 + r() * 17;
          const ry = rx * (0.45 + r() * 0.55);
          const a0 = r() * 360;
          return <ellipse key={`${k}-${i}`} cx={30 + (r() - 0.5) * 6} cy={30 + (r() - 0.5) * 6} rx={rx} ry={ry} transform={`rotate(${a0.toFixed(0)} 30 30)`} fill="none" stroke={["#8a6a3c", "#6e5230", "#a5814e"][i % 3]} strokeWidth={0.7 + r() * 0.9} strokeDasharray={`${(8 + r() * 20).toFixed(0)} ${(3 + r() * 9).toFixed(0)}`} />;
        });
      const cactus = (x: number, h: number, c: string) => (
        <svg className="skyr-cactus" viewBox="0 0 40 100" style={{ left: `${x}%`, height: `${h}%`, color: c }}>
          <path d="M16 100 L16 20 Q16 10 20 10 Q24 10 24 20 L24 100 Z M16 58 L8 58 Q4 58 4 52 L4 34 Q4 30 7 30 Q10 30 10 34 L10 50 L16 50 Z M24 48 L32 48 L32 26 Q32 22 35 22 Q38 22 38 26 L38 50 Q38 56 33 56 L24 56 Z" fill="currentColor" />
        </svg>
      );
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#e9b483, #f2d0a0 55%, #f6dfb6)" }} />
          <div className="skyr-haze" />
          <div className="skyr-mesa" />
          {cactus(8, 30, "#7a5a40")}
          {cactus(78, 22, "#8f6c4c")}
          {cactus(60, 14, "#a88466")}
          {n(10).map((i) => (
            <span key={i} className="skyr-dust" style={v({ top: `${48 + r() * 34}%`, "--d": `${r() * 2.5}s`, width: `${20 + r() * 30}%` })} />
          ))}
          <div className="skyr-desert" />
          <span className="skyr-tw-shadow" />
          <div className="skyr-tumble2">
            <svg className="skyr-tumble2-ball" viewBox="0 0 60 60">
              {weed(0)}
            </svg>
          </div>
          <div className="skyr-tumble2 skyr-tumble2-far">
            <svg className="skyr-tumble2-ball" viewBox="0 0 60 60">
              {weed(1)}
            </svg>
          </div>
          {[0.75, 1.65, 2.55, 3.45, 4.35].map((t, i) => (
            <span key={i} className="skyr-kick" style={v({ "--d": `${t}s`, left: `${-8 + i * 23}%` })} />
          ))}
        </>
      );
    }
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
    case "sky-highfive": {
      // Two hands swing in from the sides and meet in the middle: a smack, a ring of light, sparks.
      const hand = (fill: string, stroke: string) => (
        <svg viewBox="0 0 60 80" className="skyr-hand-svg">
          <path
            d="M14 44 L10 18 Q9 12 14 12 Q18 12 19 18 L22 38 L22 10 Q22 4 27 4 Q32 4 32 10 L32 36 L34 8 Q34 2 39 2 Q44 3 43 9 L41 37 L46 14 Q47 9 51 10 Q55 11 54 16 L49 46 Q52 42 56 40 Q60 39 59 44 Q55 54 48 62 Q40 74 28 74 Q16 73 14 60 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M22 38 L22 46 M32 36 L32 46 M41 37 L40 47" stroke={stroke} strokeWidth="1.4" opacity=".5" />
        </svg>
      );
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#0a1030, #23306a 65%, #48407a)" }} />
          <Stars r={r} count={50} top={70} on />
          <div className="skyr-hand skyr-hand-l">{hand("#ffd66e", "#b8862a")}</div>
          <div className="skyr-hand skyr-hand-r">{hand("#8fd8ff", "#3a86b0")}</div>
          <span className="skyr-smack-ring" />
          <span className="skyr-smack-ring" style={v({ "--d": "1.5s" })} />
          <div className="skyr-five-hit">
            <span className="skyr-pop" />
            {n(28).map((i) => (
              <span key={i} className="skyr-fw" style={v({ "--life": "1.2s", "--g": "3vmin", "--d": "1.35s" })}>
                <span className="skyr-fw-s" style={v({ "--a": `${(i / 28) * 360}deg`, "--dist": `${22 + r() * 14}vmin`, "--len": "4vmin", "--c": i % 2 ? "#ffe27a" : "#9fe0ff" })} />
              </span>
            ))}
          </div>
          <div className="skyr-flash skyr-flash-sky" style={v({ "--d": "1.35s" })} />
          <Hills colors={["#1a1f45", "#0e1230"]} low />
        </>
      );
    }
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
            <span key={i} className="skyr-petal" style={v({ left: `${-10 + r() * 80}%`, top: `${-10 + r() * 40}%`, "--d": `${r() * 3.2}s`, "--t": `${2.4 + r() * 1.6}s`, "--dx": `${40 + r() * 60}cqw`, "--dy": `${50 + r() * 50}cqh`, "--spin": `${180 + r() * 540}deg`, "--c": r() > 0.5 ? "#ffc2d6" : "#ffdbe7" })} />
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
            return <span key={i} className="skyr-lantern" style={v({ left: `${r() * 96}%`, width: `${s}vmin`, height: `${s * 1.25}vmin`, "--d": `${r() * 2.4}s`, "--t": `${4 + r() * 2}s`, "--up": `${-(55 + r() * 45)}cqh`, "--sw": `${-20 + r() * 40}px` })} />;
          })}
          <div className="skyr-town skyr-town-night" />
          <div className="skyr-windows" />
        </>
      );
    case "sky-onmyway":
      // A car driving left to right along a road at dusk: hills behind the road, ground under it,
      // headlights at the front, tail lights at the back, dust kicked up behind.
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#26305a, #6a5a8a 45%, #e8946a 80%, #f6c07a)" }} />
          <Stars r={r} count={20} top={30} on />
          <div className="skyr-omw-hills">
            <svg viewBox="0 0 100 30" preserveAspectRatio="none">
              <path d="M0 30 L0 18 Q10 6 22 14 Q34 22 46 10 Q58 0 70 12 Q82 22 92 12 Q97 8 100 10 L100 30 Z" fill="#4a4470" />
              <path d="M0 30 L0 24 Q14 14 28 22 Q42 28 56 20 Q70 12 84 22 Q94 26 100 22 L100 30 Z" fill="#3a3460" />
            </svg>
          </div>
          <div className="skyr-omw-ground" />
          <div className="skyr-road">
            <span className="skyr-road-dash" />
          </div>
          {[8, 26, 61, 84].map((x, i) => (
            <svg key={x} viewBox="0 0 12 30" className="skyr-omw-pole" style={v({ left: `${x}%`, height: `${[9, 7, 8, 6][i]}vmin` })}>
              <path d="M6 30 L6 2 M1 5 L11 5" stroke="#2a2440" strokeWidth={1.6} />
            </svg>
          ))}
          <div className="skyr-car">
            <span className="skyr-car-beam" />
            <svg viewBox="0 0 80 32" className="skyr-car-body">
              <path d="M3 23 L3 15 Q3 13 6 13 L17 12 L25 5 Q26 4 28 4 L45 4 Q47 4 48 5 L57 12 L72 13 Q77 14 77 18 L77 23 Q77 24 75 24 L5 24 Q3 24 3 23 Z" fill="#1c1a2a" />
              <path d="M27 6 L44 6 L44 12 L20 12 Z" fill="#f4c46a" opacity=".5" />
              <path d="M46 6 L47 6 L54 12 L46 12 Z" fill="#f4c46a" opacity=".5" />
              <path d="M44.5 6 L45.5 6 L45.5 12 L44.5 12 Z" fill="#1c1a2a" />
              <rect x="74" y="15" width="3.5" height="3" rx="1" fill="#fff6c8" />
              <rect x="2.5" y="15" width="2.5" height="3" rx="0.6" fill="#ff3a2a" />
              <circle cx="18" cy="24" r="5.6" fill="#0c0a12" />
              <circle cx="18" cy="24" r="2.2" fill="#6a6880" />
              <circle cx="62" cy="24" r="5.6" fill="#0c0a12" />
              <circle cx="62" cy="24" r="2.2" fill="#6a6880" />
            </svg>
            {n(6).map((i) => (
              <span key={i} className="skyr-carpuff" style={v({ "--d": `${i * 0.18}s` })} />
            ))}
          </div>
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
              <div key={i} className="skyr-hab" style={v({ left: `${6 + i * 19 + r() * 6}%`, bottom: `${8 + r() * 30}%`, width: `${(i % 2 ? 11 : 16) + r() * 5}vmin`, "--d": `${i * 0.3}s`, "--up": `${-(14 + r() * 18)}cqh`, "--dx": `${4 + r() * 8}cqw` })}>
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
      // The Thunderbird: a huge dark eagle beating up through the storm; every wingbeat is a thunderclap.
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#141826, #323a50 55%, #4e566a)" }} />
          <Clouds r={r} count={6} color="#454d63" top={30} dark />
          {[1.3, 2.3, 3.3].map((t) => (
            <div key={t} className="skyr-flash skyr-flash-sky" style={v({ "--d": `${t}s` })} />
          ))}
          <div className="skyr-tb2">
            <svg viewBox="-150 -70 300 140" className="skyr-tb2-svg">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="16 -14 -2; -24 -14 -2; 16 -14 -2" keyTimes="0; 0.5; 1" dur="1s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
                <path d="M-14 -6 C-40 -30 -80 -44 -118 -40 C-130 -38 -142 -30 -148 -20 C-136 -22 -126 -20 -118 -14 C-130 -12 -138 -4 -142 4 C-128 -2 -116 -2 -106 2 C-114 8 -118 16 -118 24 C-104 14 -88 10 -72 12 C-76 18 -76 26 -72 32 C-58 18 -38 10 -16 10 Z" fill="#0b0d15" />
                <path d="M-150 -22 L-160 -40 L-154 -38 L-166 -58" fill="none" stroke="#fff6b8" strokeWidth="2.4" className="skyr-tb2-zap" />
              </g>
              <g>
                <animateTransform attributeName="transform" type="rotate" values="-16 14 -2; 24 14 -2; -16 14 -2" keyTimes="0; 0.5; 1" dur="1s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
                <path d="M14 -6 C40 -30 80 -44 118 -40 C130 -38 142 -30 148 -20 C136 -22 126 -20 118 -14 C130 -12 138 -4 142 4 C128 -2 116 -2 106 2 C114 8 118 16 118 24 C104 14 88 10 72 12 C76 18 76 26 72 32 C58 18 38 10 16 10 Z" fill="#0b0d15" />
                <path d="M150 -22 L160 -40 L154 -38 L166 -58" fill="none" stroke="#fff6b8" strokeWidth="2.4" className="skyr-tb2-zap" />
              </g>
              <path d="M-16 -6 C-14 -22 -8 -32 0 -34 C8 -32 14 -22 16 -6 L18 16 C14 30 8 40 10 56 L0 48 L-10 56 C-8 40 -14 30 -18 16 Z" fill="#0b0d15" />
              <path d="M-8 -30 C-6 -46 6 -46 8 -30 L4 -22 L0 -14 L-4 -22 Z" fill="#0b0d15" />
              <path d="M0 -14 L-3 -20 L3 -20 Z" fill="#e0a840" />
              <circle cx="-4" cy="-32" r="1.8" fill="#ffe27a" className="skyr-tb2-eye" />
              <circle cx="4" cy="-32" r="1.8" fill="#ffe27a" className="skyr-tb2-eye" />
            </svg>
          </div>
          <Bolt r={r} left="6%" at="2.3s" h={58} w={24} />
          <Hills colors={["#262c3c", "#181c28"]} low />
        </>
      );
    default:
      return drawMore(id, r, side, double);
  }
}
