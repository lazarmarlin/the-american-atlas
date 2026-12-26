/**
 * The second batch of sky reactions (see sky-reaction.tsx for how they play). Each is drawn with
 * CSS (styles.css, the .skyr-* rules under "Sky reactions, batch two") and a little SVG.
 */
import type { ReactNode } from "react";
import { Clouds, Hills, Shell, Stars, Trees, n, v } from "@/components/sky-reaction";

/** Something drifting down from the top: falls, sways side to side and tumbles as it goes. */
function Drop({ left, size, h, t, d, sw, sp, f, ax, children }: { left: number; size: number; h?: number; t: number; d: number; sw: number; sp: number; f: number; ax: string; children: ReactNode }) {
  return (
    <span className="skyr-dr" style={v({ left: `${left}%`, width: `${size}vmin`, height: `${h ?? size}vmin`, "--t": `${t}s`, "--d": `${d}s` })}>
      <span className="skyr-dr-sway" style={v({ "--sw": `${sw}vmin`, "--sp": `${sp}s` })}>
        <span className="skyr-dr-flut" style={v({ "--f": `${f}s`, "--ax": ax })}>
          {children}
        </span>
      </span>
    </span>
  );
}
const axis = (r: () => number) => `${(r() * 2 - 1).toFixed(2)}, ${(0.4 + r()).toFixed(2)}, ${(r() * 0.6).toFixed(2)}`;
const pick = <T,>(r: () => number, xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;

const MAPLE = "M12 1 L13.6 6 L17 4.5 L16 9 L21 8.5 L18.5 12 L22 14 L16.5 15 L17 19 L13 16.5 L12.5 23 L11.5 23 L11 16.5 L7 19 L7.5 15 L2 14 L5.5 12 L3 8.5 L8 9 L7 4.5 L10.4 6 Z";
const OVAL = "M12 2 C19 6 20 16 12 22 C4 16 5 6 12 2 Z";
const PETAL = "M12 2 C18 6 20 14 12 22 C6 16 4 8 12 2 Z";
const sparklePath = (cx: number, cy: number, r: number) => {
  const k = r * 0.28;
  return `M${cx} ${cy - r} Q${cx + k} ${cy - k} ${cx + r} ${cy} Q${cx + k} ${cy + k} ${cx} ${cy + r} Q${cx - k} ${cy + k} ${cx - r} ${cy} Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`;
};
const heartPath = (cx: number, cy: number, s: number) =>
  `M${cx} ${cy + 0.6 * s} C${cx - 1.1 * s} ${cy - 0.1 * s} ${cx - 0.55 * s} ${cy - 0.95 * s} ${cx} ${cy - 0.3 * s} C${cx + 0.55 * s} ${cy - 0.95 * s} ${cx + 1.1 * s} ${cy - 0.1 * s} ${cx} ${cy + 0.6 * s}Z`;

/** Sparkles that pop in and twinkle round a point. */
function Twinkles({ r, count, color, from = 0, area = [10, 10, 80, 60] }: { r: () => number; count: number; color: string; from?: number; area?: number[] }) {
  return (
    <>
      {n(count).map((i) => {
        const s = 3 + r() * 5;
        return (
          <svg key={i} viewBox="-10 -10 20 20" className="skyr-twk" style={v({ left: `${area[0]! + r() * area[2]!}%`, top: `${area[1]! + r() * area[3]!}%`, width: `${s}vmin`, height: `${s}vmin`, "--d": `${from + r() * 2.6}s`, "--tw": `${0.7 + r() * 0.9}s` })}>
            <path d={sparklePath(0, 0, 9)} fill={color} />
          </svg>
        );
      })}
    </>
  );
}

/** Little rectangles of confetti drifting down from the top, from a moment on. */
function Paper({ r, count, colors, from = 0 }: { r: () => number; count: number; colors: string[]; from?: number }) {
  return (
    <>
      {n(count).map((i) => (
        <Drop key={i} left={r() * 100} size={1.6 + r() * 1.6} h={0.9 + r()} t={2.4 + r() * 2} d={from + r() * 1.4} sw={2 + r() * 4} sp={0.5 + r() * 0.6} f={0.5 + r() * 0.8} ax={axis(r)}>
          <span className="skyr-paper" style={{ background: pick(r, colors) }} />
        </Drop>
      ))}
    </>
  );
}

function newYear() {
  const d = new Date();
  return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
}

export function drawMore(id: string, r: () => number, side: "mine" | "theirs", double: boolean): ReactNode {
  switch (id) {
    case "sky-autumn": {
      const COLORS = ["#d9481e", "#e8742a", "#f0a12b", "#c2331b", "#b5652a", "#e3b23c"];
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#f2a865, #f6cf93 52%, #fae6c2)" }} />
          <div className="skyr-softsun" />
          <Clouds r={r} count={3} color="#fde6c8" top={24} />
          <Hills colors={["#d48a4a", "#b2643a"]} />
          {[8, 24, 70, 88, 46].map((x, i) => {
            const s = [24, 18, 22, 16, 13][i]!;
            const c = [["#d9481e", "#f0a12b"], ["#e8742a", "#c2331b"], ["#f0a12b", "#d9481e"], ["#c2331b", "#e3b23c"], ["#e3b23c", "#e8742a"]][i]!;
            return (
              <svg key={i} viewBox="0 0 40 50" className="skyr-ftree" style={v({ left: `${x}%`, width: `${s}vmin`, height: `${s * 1.25}vmin`, bottom: `${3 + (i % 2) * 3}%`, "--d": `${i * 0.3}s` })}>
                <path d="M19 50 L19 30 L15 24 M19 34 L25 26 M21 50 L21 30" stroke="#5a3420" strokeWidth={3} fill="none" strokeLinecap="round" />
                <circle cx={13} cy={22} r={10} fill={c[0]} />
                <circle cx={27} cy={20} r={11} fill={c[1]} />
                <circle cx={20} cy={11} r={10} fill={c[0]} />
                <circle cx={20} cy={24} r={8} fill={c[1]} opacity={0.85} />
              </svg>
            );
          })}
          <div className="skyr-leafbed" />
          {n(double ? 56 : 36).map((i) => {
            const leaf = r() < 0.6 ? MAPLE : OVAL;
            const c = pick(r, COLORS);
            return (
              <Drop key={i} left={-4 + r() * 104} size={3.5 + r() * 5} t={3.4 + r() * 2.4} d={r() * 2.6} sw={3 + r() * 7} sp={0.8 + r() * 0.9} f={1.4 + r() * 1.8} ax={axis(r)}>
                <svg viewBox="0 0 24 24">
                  <path d={leaf} fill={c} />
                  <path d="M12 22 L12 7" stroke="rgba(80,30,10,.45)" strokeWidth={0.8} />
                </svg>
              </Drop>
            );
          })}
        </>
      );
    }
    case "sky-rocket":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#05081a, #101a3c 55%, #2a2a5a 85%, #4a3a6a)" }} />
          <Stars r={r} count={50} top={85} on />
          <div className="skyr-rmoon" />
          <div className="skyr-rmoon-puff" />
          <svg viewBox="0 0 20 24" className="skyr-rflag">
            <path d="M3 24 L3 2" stroke="#ddd" strokeWidth={1.4} />
            <path d="M3 2 L17 5 L3 9 Z" fill="#e23d2b" />
          </svg>
          <Hills colors={["#1a1838", "#0f0e24"]} low />
          <div className="skyr-rpad" />
          {n(14).map((i) => (
            <span key={i} className="skyr-rsmoke" style={v({ "--d": `${0.5 + r() * 1.2}s`, "--dx": `${(r() * 2 - 1) * 26}cqw` })} />
          ))}
          <div className="skyr-rocket">
            <svg viewBox="0 0 40 100" className="skyr-rocket-svg">
              <g className="skyr-rflame">
                <path d="M12 76 Q20 108 28 76 Z" fill="#ff7a1a" />
                <path d="M15 76 Q20 98 25 76 Z" fill="#ffd23a" />
              </g>
              <path d="M8 62 L2 80 L12 74 Z" fill="#e23d2b" />
              <path d="M32 62 L38 80 L28 74 Z" fill="#e23d2b" />
              <path d="M20 2 C30 12 32 30 32 50 L32 72 L8 72 L8 50 C8 30 10 12 20 2 Z" fill="#f4f1ea" />
              <path d="M20 2 C26 8 29 16 30.5 24 L9.5 24 C11 16 14 8 20 2 Z" fill="#e23d2b" />
              <path d="M32 50 L32 72 L26 72 C28 60 28 40 26 26 L30.6 26 C31.6 34 32 42 32 50 Z" fill="rgba(0,0,0,.12)" />
              <circle cx={20} cy={40} r={6} fill="#3d8fd4" stroke="#9aa4b8" strokeWidth={2} />
              <circle cx={18} cy={38} r={1.8} fill="#cfe8ff" />
              <path d="M17 72 L17 78 L23 78 L23 72 Z" fill="#6a6f80" />
            </svg>
          </div>
        </>
      );
    case "sky-newyear": {
      const year = String(newYear());
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#06071c, #14143a 50%, #2a1f5a 85%, #3a2a66)" }} />
          <Stars r={r} count={36} top={60} on />
          <div className="skyr-ny-pole" />
          <div className="skyr-ny-ball">
            <svg viewBox="-20 -20 40 40">
              <defs>
                <radialGradient id="nyball" cx="35%" cy="30%" r="75%">
                  <stop offset="0" stopColor="#ffffff" />
                  <stop offset="0.35" stopColor="#bfe3ff" />
                  <stop offset="0.7" stopColor="#6a7ad8" />
                  <stop offset="1" stopColor="#2a2a7a" />
                </radialGradient>
                <clipPath id="nyclip">
                  <circle r={18} />
                </clipPath>
              </defs>
              <circle r={18} fill="url(#nyball)" />
              <g clipPath="url(#nyclip)" stroke="rgba(255,255,255,.5)" strokeWidth={0.6}>
                {n(9).map((i) => (
                  <path key={`h${i}`} d={`M-20 ${-16 + i * 4} L20 ${-16 + i * 4}`} />
                ))}
                {n(9).map((i) => (
                  <ellipse key={`v${i}`} rx={Math.abs(-16 + i * 4) + 0.1} ry={18} fill="none" />
                ))}
              </g>
              {n(10).map((i) => (
                <path key={i} className="skyr-ny-glint" style={v({ "--d": `${(i * 0.23) % 1.4}s` })} d={sparklePath(-12 + ((i * 7) % 24), -12 + ((i * 11) % 24), 3)} fill="#fff" />
              ))}
            </svg>
          </div>
          <div className="skyr-town skyr-town-night" />
          <div className="skyr-windows" />
          {["3", "2", "1"].map((t, i) => (
            <span key={t} className="skyr-ny-n" style={v({ "--d": `${0.9 + i}s` })}>
              {t}
            </span>
          ))}
          <div className="skyr-ny-burst" />
          <span className="skyr-ny-year">
            <span className="skyr-ny-happy">Happy New Year</span>
            {year}
          </span>
          {n(double ? 9 : 6).map((i) => (
            <Shell key={i} r={r} left={`${12 + r() * 76}%`} top={`${10 + r() * 30}%`} at={3.75 + i * 0.22} c={pick(r, ["#ffd54a", "#ff6a8a", "#7ad0ff", "#b88aff", "#fff4c8"])} kind={pick(r, ["peony", "ring", "willow"] as const)} />
          ))}
          <Paper r={r} count={40} colors={["#ffd54a", "#f4f1ea", "#e6b23a", "#ff8ab0", "#8ad0ff"]} from={3.7} />
        </>
      );
    }
    case "sky-trophy":
      return (
        <>
          <div className="skyr-fill" style={{ background: "radial-gradient(ellipse at 50% 70%, #3a2a6a, #1a143a 60%, #0c0a1e)" }} />
          <span className="skyr-spot" style={v({ left: "-6%", "--a0": "50deg", "--a1": "24deg" })} />
          <span className="skyr-spot" style={v({ right: "-6%", "--a0": "-50deg", "--a1": "-24deg" })} />
          <div className="skyr-podium">
            <span>1</span>
          </div>
          <div className="skyr-smack-ring skyr-trophy-ring" style={v({ "--d": "1.55s" })} />
          <div className="skyr-trophy">
            <svg viewBox="0 0 80 100">
              <defs>
                <linearGradient id="gold" x1="0" x2="1">
                  <stop offset="0" stopColor="#b8801a" />
                  <stop offset="0.35" stopColor="#ffe48a" />
                  <stop offset="0.6" stopColor="#f6c343" />
                  <stop offset="1" stopColor="#a8701a" />
                </linearGradient>
                <clipPath id="cup">
                  <path d="M16 8 L64 8 C64 40 54 54 40 56 C26 54 16 40 16 8 Z M36 56 L44 56 L46 72 L34 72 Z M24 72 L56 72 L60 84 L20 84 Z" />
                </clipPath>
              </defs>
              <path d="M18 14 C4 14 2 34 22 42" fill="none" stroke="url(#gold)" strokeWidth={5} />
              <path d="M62 14 C76 14 78 34 58 42" fill="none" stroke="url(#gold)" strokeWidth={5} />
              <path d="M16 8 L64 8 C64 40 54 54 40 56 C26 54 16 40 16 8 Z" fill="url(#gold)" />
              <path d="M36 56 L44 56 L46 72 L34 72 Z" fill="url(#gold)" />
              <path d="M24 72 L56 72 L60 84 L20 84 Z" fill="url(#gold)" />
              <rect x={16} y={84} width={48} height={10} rx={2} fill="#5a3a1a" />
              <path d={sparklePath(40, 28, 9)} fill="#fff8d8" />
              <g clipPath="url(#cup)">
                <rect className="skyr-trophy-shine" x={-30} y={0} width={14} height={100} fill="rgba(255,255,255,.55)" />
              </g>
            </svg>
          </div>
          <Twinkles r={r} count={16} color="#ffe48a" from={1.6} area={[14, 18, 72, 44]} />
          <Paper r={r} count={double ? 60 : 38} colors={["#f6c343", "#ffe48a", "#fff4c8", "#e6a23a"]} from={1.6} />
        </>
      );
    case "sky-disco": {
      const COLS = ["#ff4fa0", "#4fd0ff", "#ffe14f", "#8a5cff", "#4fff9a", "#ff7a3a"];
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#0c0618, #1e0c3a 60%, #2c1048)" }} />
          {n(6).map((i) => (
            <span key={i} className="skyr-dbeam" style={v({ "--c": COLS[i]!, "--a0": `${-60 + i * 22}deg`, "--a1": `${-10 + ((i * 37) % 60) - 30}deg`, "--sp": `${1.6 + (i % 3) * 0.5}s` })} />
          ))}
          {n(40).map((i) => (
            <span key={i} className="skyr-ddot" style={v({ top: `${r() * 80}%`, background: pick(r, COLS), "--t": `${2.4 + r() * 2}s`, "--d": `${0.8 + r() * -2.4}s`, width: `${1 + r() * 1.4}vmin`, height: `${1 + r() * 1.4}vmin` })} />
          ))}
          <div className="skyr-floor">
            {n(32).map((i) => (
              <span key={i} className="skyr-tile" style={v({ "--c": COLS[(i * 5 + Math.floor(i / 8)) % COLS.length]!, "--d": `${0.8 + ((i * 7) % 11) * 0.11}s` })} />
            ))}
          </div>
          <div className="skyr-dstring" />
          <div className="skyr-dball">
            <svg viewBox="-30 -30 60 60">
              <defs>
                <pattern id="dfacets" width="8" height="6" patternUnits="userSpaceOnUse">
                  <rect width="8" height="6" fill="#8a8aa8" />
                  <rect x="0.5" y="0.5" width="3.3" height="2.3" fill="#e8e8ff" />
                  <rect x="4.2" y="0.5" width="3.3" height="2.3" fill="#b8b8d8" />
                  <rect x="0.5" y="3.2" width="3.3" height="2.3" fill="#a0a0c8" />
                  <rect x="4.2" y="3.2" width="3.3" height="2.3" fill="#ffffff" />
                  <animateTransform attributeName="patternTransform" type="translate" from="0 0" to="16 0" dur="0.8s" repeatCount="indefinite" />
                </pattern>
                <radialGradient id="dshade" cx="38%" cy="32%" r="70%">
                  <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
                  <stop offset="0.6" stopColor="#000" stopOpacity="0" />
                  <stop offset="1" stopColor="#000" stopOpacity="0.55" />
                </radialGradient>
              </defs>
              <circle r={26} fill="url(#dfacets)" />
              <circle r={26} fill="url(#dshade)" />
              {n(6).map((i) => (
                <path key={i} className="skyr-ny-glint" style={v({ "--d": `${i * 0.21}s` })} d={sparklePath(-16 + ((i * 13) % 30), -16 + ((i * 17) % 30), 4)} fill="#fff" />
              ))}
            </svg>
          </div>
        </>
      );
    }
    case "sky-fishing":
      // Early morning on a still lake: a rod propped on the dock, the bobber twitches, dips, and a fish
      // jumps clean out of the water and back in.
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#86b8dc, #c8dcea 45%, #f6dcb4 62%)" }} />
          <div className="skyr-softsun skyr-fish-sun" />
          <svg viewBox="0 0 100 12" preserveAspectRatio="none" className="skyr-fish-trees">
            <path d="M0 12 L0 7 L3 4 L5 7 L8 2 L11 6 L14 3 L17 7 L20 1 L24 6 L27 3 L30 7 L34 2 L37 6 L41 4 L44 7 L48 1 L52 6 L55 3 L59 7 L62 2 L66 6 L69 4 L73 7 L77 2 L80 6 L84 3 L88 7 L91 2 L95 6 L100 4 L100 12 Z" fill="#46705a" />
            <path d="M0 12 L0 9 L4 7 L8 9 L13 6 L18 9 L24 7 L30 9 L36 6 L42 9 L48 7 L55 9 L62 6 L68 9 L75 7 L82 9 L88 6 L94 9 L100 7 L100 12 Z" fill="#355a48" />
          </svg>
          <div className="skyr-fish-lake">
            {n(12).map((i) => (
              <span key={i} className="skyr-lm-glint" style={v({ left: `${r() * 90}%`, top: `${6 + r() * 86}%`, width: `${5 + r() * 12}vmin`, "--d": `${r() * 2}s` })} />
            ))}
          </div>
          {[0, 1].map((i) => (
            <svg key={i} viewBox="0 0 24 10" className="skyr-gull" style={v({ top: `${14 + i * 8}%`, "--d": `${0.4 + i * 1.2}s`, "--t": `${7 + i}s`, width: `${8 - i * 2}vmin`, height: `${3.4 - i}vmin` })}>
              <path d="M1 6 Q6 0 12 6 Q18 0 23 6" stroke="#3a4a58" strokeWidth={1.6} fill="none" strokeLinecap="round">
                <animate attributeName="d" dur="0.7s" repeatCount="indefinite" values="M1 6 Q6 0 12 6 Q18 0 23 6; M1 3 Q6 5 12 6 Q18 5 23 3; M1 6 Q6 0 12 6 Q18 0 23 6" />
              </path>
            </svg>
          ))}
          {[0.15, 2.05, 2.3, 3.45].map((d, i) => (
            <span key={i} className="skyr-fish-ripple" style={v({ left: `${[64, 64, 72, 46][i]}%`, "--d": `${d}s` })} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="skyr-fish-line">
            <path d="M42 56 Q54 62 64 70.5" stroke="rgba(255,255,255,.75)" strokeWidth={1} fill="none" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="skyr-bobber">
            <svg viewBox="0 0 20 26">
              <circle cx={10} cy={14} r={8} fill="#fff" />
              <path d="M2 14 A8 8 0 0 1 18 14 Z" fill="#e2483a" />
              <rect x={9} y={1} width={2} height={6} fill="#3a3a3a" />
            </svg>
          </div>
          <div className="skyr-fishjump">
            <svg viewBox="0 0 60 26">
              <path d="M4 13 C14 2 36 0 48 11 L58 4 L55 13 L58 22 L48 15 C36 26 14 24 4 13 Z" fill="#6a9a6a" />
              <path d="M8 14 C18 20 34 21 46 14" stroke="#e8a07a" strokeWidth={3} fill="none" opacity={0.8} />
              <path d="M24 6 L30 1 L34 6 Z" fill="#5a8a5a" />
              <circle cx={12} cy={11} r={1.8} fill="#1a2a1a" />
              {n(8).map((k) => (
                <circle key={k} cx={20 + k * 3.4} cy={9 + (k % 3) * 2} r={0.9} fill="#2a4a2a" opacity={0.6} />
              ))}
            </svg>
          </div>
          {n(10).map((i) => (
            <span key={i} className="skyr-fish-drop" style={v({ left: `${70 + r() * 6}%`, "--d": `${2.25 + r() * 0.15}s`, "--dx": `${(r() * 2 - 1) * 8}cqw`, "--up": `${-(5 + r() * 8)}cqh` })} />
          ))}
          {n(10).map((i) => (
            <span key={`b${i}`} className="skyr-fish-drop" style={v({ left: `${44 + r() * 6}%`, "--d": `${3.4 + r() * 0.15}s`, "--dx": `${(r() * 2 - 1) * 8}cqw`, "--up": `${-(4 + r() * 7)}cqh` })} />
          ))}
          <div className="skyr-dock">
            <svg viewBox="0 0 60 30" preserveAspectRatio="none">
              <rect x={0} y={6} width={58} height={6} fill="#a87a4a" />
              <path d="M0 6 L58 6 M14 6 L14 12 M29 6 L29 12 M44 6 L44 12" stroke="#7a5430" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
              {[6, 26, 50].map((x) => (
                <rect key={x} x={x} y={12} width={3} height={18} fill="#6a4a2a" />
              ))}
            </svg>
          </div>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="skyr-fish-rod">
            <path d="M14 82 L42 56" stroke="#5a3a1e" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <svg viewBox="0 0 40 30" className="skyr-reeds">
            {[4, 9, 14, 20, 26, 32].map((x, i) => (
              <path key={x} d={`M${x} 30 Q${x + (i % 2 ? 3 : -2)} 16 ${x + (i % 2 ? 1 : -1)} ${4 + (i % 3) * 3}`} stroke="#4a7a3a" strokeWidth={1.8} fill="none" className="skyr-reed" style={v({ "--d": `${i * 0.2}s` })} />
            ))}
            <ellipse cx={18} cy={8} rx={1.6} ry={4} fill="#6a4a2a" />
            <ellipse cx={29} cy={11} rx={1.6} ry={4} fill="#6a4a2a" />
          </svg>
        </>
      );
    case "sky-payday":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#eaf7e2, #cdebc0 60%, #b2deA0)" }} />
          <div className="skyr-payrays" />
          {n(double ? 44 : 28).map((i) => (
            <Drop key={i} left={-4 + r() * 100} size={13 + r() * 4} h={6.4 + r() * 1.6} t={3 + r() * 2} d={r() * 2.6} sw={3 + r() * 6} sp={0.7 + r() * 0.7} f={1 + r() * 1.4} ax={axis(r)}>
              <svg viewBox="0 0 60 28" preserveAspectRatio="none">
                <rect width={60} height={28} rx={2} fill="#7fbf6a" />
                <rect x={3} y={3} width={54} height={22} rx={1} fill="none" stroke="#3e7a3a" strokeWidth={1.4} />
                <ellipse cx={30} cy={14} rx={8} ry={9} fill="#a8d898" stroke="#3e7a3a" strokeWidth={1} />
                <text x={30} y={19} fontSize={13} fontWeight={900} textAnchor="middle" fill="#2c5a2a" fontFamily="Georgia, serif">
                  $
                </text>
                <circle cx={10} cy={14} r={3} fill="#3e7a3a" opacity={0.5} />
                <circle cx={50} cy={14} r={3} fill="#3e7a3a" opacity={0.5} />
              </svg>
            </Drop>
          ))}
          <div className="skyr-paystack" />
          {n(12).map((i) => (
            <span key={i} className="skyr-coin" style={v({ left: `${6 + r() * 86}%`, "--d": `${0.3 + r() * 2.8}s`, "--b": `${3 + r() * 9}%` })}>
              <span className="skyr-coin-face">$</span>
            </span>
          ))}
        </>
      );
    case "sky-roses": {
      const REDS = ["#c8102e", "#e0304a", "#a80c26", "#f05a78", "#ff8aa0"];
      const Rose = ({ x, s, d }: { x: number; s: number; d: number }) => (
        <svg viewBox="-30 -70 60 130" className="skyr-rose" style={v({ left: `${x}%`, width: `${s}vmin`, height: `${s * 2.16}vmin`, "--d": `${d}s` })}>
          <path className="skyr-rose-stem" pathLength={100} d="M0 60 C-6 30 6 10 0 -30" stroke="#2f7a3a" strokeWidth={3.4} fill="none" strokeLinecap="round" />
          <path className="skyr-rose-leaf" d="M-1 24 C-18 14 -24 24 -26 30 C-16 32 -8 30 -1 24 Z" fill="#3e9a4a" style={v({ "--d": `${d + 0.6}s` })} />
          <path className="skyr-rose-leaf" d="M1 6 C16 -4 22 4 24 10 C14 12 8 12 1 6 Z" fill="#3e9a4a" style={v({ "--d": `${d + 0.8}s` })} />
          <g className="skyr-rose-bloom" style={v({ "--d": `${d + 1}s` })}>
            {n(6).map((i) => (
              <ellipse key={`o${i}`} cx={0} cy={-46} rx={11} ry={15} transform={`rotate(${i * 60} 0 -36)`} fill="#a80c26" />
            ))}
            {n(5).map((i) => (
              <ellipse key={`m${i}`} cx={0} cy={-42} rx={9} ry={11} transform={`rotate(${i * 72 + 30} 0 -36)`} fill="#d01a36" />
            ))}
            <circle cx={0} cy={-36} r={9} fill="#e0304a" />
            <path d="M-5 -36 C-5 -42 5 -42 5 -36 C5 -31 -2 -30 -2 -35 C-2 -38 2 -38 2 -36" stroke="#8a0a20" strokeWidth={1.4} fill="none" />
          </g>
        </svg>
      );
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#fde6ec, #fbd2de 55%, #f6b8ca)" }} />
          {n(10).map((i) => {
            const s = 10 + r() * 18;
            return <span key={i} className="skyr-bokeh" style={v({ left: `${r() * 100}%`, top: `${r() * 70}%`, width: `${s}vmin`, height: `${s}vmin`, "--d": `${r() * 2}s` })} />;
          })}
          <Rose x={50} s={30} d={0.1} />
          <Rose x={24} s={20} d={0.5} />
          <Rose x={77} s={22} d={0.8} />
          {n(double ? 50 : 32).map((i) => (
            <Drop key={i} left={r() * 100} size={2.6 + r() * 3} t={3.6 + r() * 2} d={0.6 + r() * 2.6} sw={3 + r() * 5} sp={0.9 + r()} f={1.6 + r() * 1.6} ax={axis(r)}>
              <svg viewBox="0 0 24 24">
                <path d={PETAL} fill={pick(r, REDS)} />
              </svg>
            </Drop>
          ))}
        </>
      );
    }
    case "sky-shook":
      return (
        <div className="skyr-quake">
          <div className="skyr-fill" style={{ background: "linear-gradient(#cfd8e2, #e8e2d2 70%)" }} />
          <Clouds r={r} count={3} color="#f4f4f4" top={22} />
          {[18, 46, 74].map((x, i) => (
            <svg key={i} viewBox="0 0 40 50" className="skyr-house" style={v({ left: `${x}%`, width: `${[18, 22, 16][i]}vmin`, height: `${[22, 28, 20][i]}vmin`, "--d": `${0.3 + i * 0.15}s` })}>
              <path d="M2 22 L20 4 L38 22 Z" fill={["#b8574a", "#4a6a9a", "#7a8a4a"][i]} />
              <rect x={6} y={21} width={28} height={29} fill={["#f0e0c8", "#e8eef4", "#f4ead8"][i]} />
              <rect x={10} y={26} width={7} height={7} fill="#6a8ab8" />
              <rect x={23} y={26} width={7} height={7} fill="#6a8ab8" />
              <rect x={16} y={37} width={8} height={13} fill="#6a4a3a" />
            </svg>
          ))}
          <div className="skyr-ground" />
          <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="skyr-crack">
            <path d="M-2 10 L12 14 L20 9 L31 16 L40 11 L50 18 L58 12 L67 19 L77 13 L88 17 L102 12" stroke="#2a1c12" strokeWidth={2.4} fill="none" vectorEffect="non-scaling-stroke" pathLength={1} />
            <path d="M31 16 L33 26 M50 18 L47 29 M67 19 L71 28 M20 9 L18 3 M77 13 L80 4" stroke="#2a1c12" strokeWidth={1.4} fill="none" vectorEffect="non-scaling-stroke" pathLength={1} className="skyr-crack-fork" />
          </svg>
          {n(14).map((i) => (
            <span key={i} className="skyr-kick skyr-quake-dust" style={v({ left: `${r() * 92}%`, "--d": `${0.5 + r() * 3}s` })} />
          ))}
          {n(18).map((i) => (
            <Drop key={i} left={r() * 100} size={1.4 + r() * 2.4} t={1.6 + r()} d={0.4 + r() * 3.4} sw={0.6} sp={0.4} f={0.6 + r()} ax={axis(r)}>
              <span className="skyr-pebble" />
            </Drop>
          ))}
        </div>
      );
    case "sky-bubbles":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#c8f4f4, #96dceb 50%, #5cb6dc)" }} />
          <div className="skyr-uwrays" />
          {n(double ? 54 : 36).map((i) => {
            const s = 3 + r() * 11;
            return (
              <span key={i} className="skyr-bub" style={v({ left: `${r() * 100}%`, width: `${s}vmin`, height: `${s}vmin`, "--t": `${2.8 + r() * 2.4}s`, "--d": `${r() * 2.4}s` })}>
                <span className="skyr-bub-in" style={v({ "--sw": `${1 + r() * 3}vmin`, "--sp": `${0.6 + r() * 0.8}s` })} />
              </span>
            );
          })}
          {n(9).map((i) => {
            const s = 8 + r() * 10;
            return (
              <span key={i} className="skyr-bubpop" style={v({ left: `${8 + r() * 80}%`, top: `${14 + r() * 50}%`, width: `${s}vmin`, height: `${s}vmin`, "--d": `${0.4 + r() * 3}s` })}>
                <span className="skyr-bub-in" style={v({ "--sw": "0.6vmin", "--sp": "0.7s" })} />
              </span>
            );
          })}
        </>
      );
    case "sky-coffee":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#fbe7cc, #f2cf9e 60%, #e6b67e)" }} />
          <div className="skyr-winlight" />
          <div className="skyr-table" />
          {n(10).map((i) => (
            <Drop key={i} left={r() * 100} size={2.6 + r() * 1.6} h={2 + r()} t={2 + r() * 1.4} d={r() * 1.4} sw={1} sp={0.6} f={0.6 + r() * 0.6} ax={axis(r)}>
              <svg viewBox="0 0 20 14" preserveAspectRatio="none">
                <ellipse cx={10} cy={7} rx={9.5} ry={6.5} fill="#5a3420" />
                <path d="M4 3 Q10 9 16 11" stroke="#2e180c" strokeWidth={1.4} fill="none" />
              </svg>
            </Drop>
          ))}
          <div className="skyr-mug">
            <svg viewBox="0 0 100 90">
              <ellipse cx={46} cy={84} rx={44} ry={6} fill="#e8dccc" />
              <ellipse cx={46} cy={82} rx={34} ry={4} fill="#d0c0aa" />
              <path d="M76 30 C96 30 96 62 74 62" stroke="#f4f0e8" strokeWidth={8} fill="none" />
              <path d="M14 18 L78 18 L74 74 C74 80 18 80 18 74 Z" fill="#f4f0e8" />
              <path d="M16 40 L76 40 L75 50 L17 50 Z" fill="#e2483a" />
              <ellipse cx={46} cy={18} rx={32} ry={7} fill="#e8dfd2" />
              <ellipse cx={46} cy={19} rx={28} ry={5} fill="#6a3a1e" />
              <path d="M40 19 C42 15 50 15 52 19 C50 22 42 22 40 19 Z" fill="#c08a5a" opacity={0.8} />
            </svg>
          </div>
          <svg viewBox="0 0 100 100" className="skyr-steam">
            {[30, 50, 70].map((x, i) => (
              <path key={i} className="skyr-steam-line" style={v({ "--d": `${0.6 + i * 0.35}s` })} d={`M${x} 98 C${x - 10} 82 ${x + 10} 70 ${x} 56 C${x - 10} 42 ${x + 8} 30 ${x} 16`} />
            ))}
            <path className="skyr-steam-heart" d={heartPath(50, 34, 22)} />
          </svg>
        </>
      );
    case "sky-hug": {
      // Two round little friends hurry in from the sides and squeeze each other; hearts pop out.
      const Hugger = ({ body, dark, cheek }: { body: string; dark: string; cheek: string }) => (
        <svg viewBox="0 0 100 100" className="skyr-hugger-svg">
          <circle cx={26} cy={22} r={11} fill={body} />
          <circle cx={26} cy={22} r={5} fill={cheek} />
          <circle cx={74} cy={22} r={11} fill={body} />
          <circle cx={74} cy={22} r={5} fill={cheek} />
          <ellipse cx={50} cy={58} rx={40} ry={39} fill={body} />
          <ellipse cx={50} cy={70} rx={24} ry={20} fill="#fff" opacity={0.35} />
          <g className="skyr-hug-open">
            <circle cx={40} cy={50} r={4} fill="#2a2030" />
            <circle cx={66} cy={50} r={4} fill="#2a2030" />
            <circle cx={41.5} cy={48.5} r={1.3} fill="#fff" />
            <circle cx={67.5} cy={48.5} r={1.3} fill="#fff" />
          </g>
          <g className="skyr-hug-shut">
            <path d="M35 51 Q40 46 45 51 M61 51 Q66 46 71 51" stroke="#2a2030" strokeWidth={2.6} fill="none" strokeLinecap="round" />
          </g>
          <ellipse cx={32} cy={60} rx={6} ry={4} fill={cheek} opacity={0.75} />
          <ellipse cx={74} cy={60} rx={6} ry={4} fill={cheek} opacity={0.75} />
          <path d="M47 60 Q53 66 59 60" stroke={dark} strokeWidth={2.6} fill="none" strokeLinecap="round" />
        </svg>
      );
      // Arms at different heights (one round the shoulders, one round the middle) so they don't cross.
      const Arm = ({ body, dark, y }: { body: string; dark: string; y: number }) => (
        <svg viewBox="0 0 100 100" className="skyr-hugger-svg">
          <g className="skyr-hugarm" style={v({ transformOrigin: `76px ${y}px` })}>
            <path d={`M76 ${y} Q90 ${y + 5} 104 ${y + 2}`} stroke={dark} strokeWidth={15} fill="none" strokeLinecap="round" />
            <path d={`M76 ${y} Q90 ${y + 5} 104 ${y + 2}`} stroke={body} strokeWidth={11} fill="none" strokeLinecap="round" />
          </g>
        </svg>
      );
      const L = { body: "#f6a86a", dark: "#c8743a", cheek: "#ff8a8a" };
      const R = { body: "#a89ae8", dark: "#6a5ab8", cheek: "#ff9ac8" };
      return (
        <>
          <div className="skyr-fill" style={{ background: "radial-gradient(ellipse at 50% 70%, #fff0e4, #ffd6c8 45%, #f6b4b0)" }} />
          <div className="skyr-hug-glow" />
          {n(double ? 30 : 18).map((i) => (
            <span key={i} className="skyr-hugheart" style={v({ left: `${r() * 100}%`, width: `${3 + r() * 4}vmin`, height: `${3 + r() * 4}vmin`, "--d": `${0.4 + r() * 3.6}s`, "--t": `${2.4 + r() * 1.6}s`, "--dx": `${(r() * 2 - 1) * 10}cqw` })}>
              <svg viewBox="-10 -10 20 20">
                <path d={heartPath(0, 0, 8)} fill={pick(r, ["#ff6a8a", "#ff8aa8", "#f64a6a", "#ffb0c4"])} />
              </svg>
            </span>
          ))}
          <div className="skyr-hugpair">
            <div className="skyr-hugger skyr-hugger-l">
              <Hugger {...L} />
            </div>
            <div className="skyr-hugger skyr-hugger-r">
              <Hugger {...R} />
            </div>
            <div className="skyr-hugger skyr-hugger-l">
              <Arm {...L} y={70} />
            </div>
            <div className="skyr-hugger skyr-hugger-r">
              <Arm {...R} y={84} />
            </div>
            {n(12).map((i) => (
              <span key={i} className="skyr-hugburst" style={v({ "--a": `${i * 30 + r() * 12}deg`, "--dist": `${18 + r() * 14}vmin` })}>
                <svg viewBox="-10 -10 20 20">
                  <path d={heartPath(0, 0, 8)} fill={i % 2 ? "#ff6a8a" : "#ffb0c4"} />
                </svg>
              </span>
            ))}
          </div>
        </>
      );
    }
    case "sky-lakemonster":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#34405e, #6e6a8e 45%, #d8a48a 70%, #f0c69a)" }} />
          <div className="skyr-lm-sun" />
          <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="skyr-lm-mtn">
            <path d="M0 20 L0 12 L10 6 L18 10 L28 2 L40 11 L52 5 L62 10 L74 3 L86 9 L100 6 L100 20 Z" fill="#4a4a6a" />
            <path d="M0 20 L0 15 L14 11 L26 15 L38 10 L54 15 L68 11 L82 15 L100 12 L100 20 Z" fill="#2e3048" />
          </svg>
          <div className="skyr-lm-lake">
            {n(14).map((i) => (
              <span key={i} className="skyr-lm-glint" style={v({ left: `${r() * 90}%`, top: `${8 + r() * 80}%`, width: `${6 + r() * 14}vmin`, "--d": `${r() * 2}s` })} />
            ))}
          </div>
          <div className="skyr-lm-clip">
            <svg viewBox="0 0 200 110" className="skyr-lm-beast">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="-4 46 104; 5 46 104; -4 46 104" dur="2.6s" repeatCount="indefinite" />
                <path d="M30 110 C30 70 26 40 40 22 C48 12 62 10 70 16 C76 20 76 26 70 28 C62 28 58 26 54 30 C46 40 52 76 58 110 Z" fill="#1c2a2a" />
                <circle cx={64} cy={19} r={2.2} fill="#ffe27a" />
                <path d="M44 20 L40 12 L48 16 Z" fill="#1c2a2a" />
              </g>
              <path d="M88 110 C92 84 114 80 120 110 Z" fill="#1c2a2a" />
              <path d="M134 110 C138 90 156 88 160 110 Z" fill="#1c2a2a" />
              <path d="M168 110 C174 98 186 96 190 104 C186 104 180 106 178 110 Z" fill="#1c2a2a" />
            </svg>
          </div>
          {[22, 52, 72, 86].map((x, i) => (
            <span key={i} className="skyr-lm-ripple" style={v({ left: `${x}%`, "--d": `${0.8 + i * 0.5}s` })} />
          ))}
          <div className="skyr-lm-mist" />
        </>
      );
    case "sky-ghosts":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#080b1e, #161a3c 55%, #2a2850)" }} />
          <Stars r={r} count={30} top={60} on />
          <div className="skyr-moon skyr-moon-full" />
          <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="skyr-yard">
            <path d="M0 30 L0 20 Q25 14 50 19 T100 17 L100 30 Z" fill="#141626" />
          </svg>
          {[10, 28, 64, 84].map((x, i) => (
            <svg key={i} viewBox="0 0 20 26" className="skyr-stone" style={v({ left: `${x}%`, width: `${[8, 6, 9, 6][i]}vmin`, height: `${[10, 7.5, 11, 7.5][i]}vmin`, rotate: `${[-6, 4, -2, 8][i]}deg` })}>
              <path d="M2 26 L2 10 C2 2 18 2 18 10 L18 26 Z" fill="#3a3e5a" />
              <path d="M7 12 L13 12 M10 9 L10 18" stroke="#23263a" strokeWidth={1.6} />
            </svg>
          ))}
          <svg viewBox="0 0 60 80" className="skyr-deadtree">
            <path d="M30 80 L30 40 L18 24 L10 26 M30 52 L44 34 L52 30 M44 34 L46 22 M18 24 L16 12 M30 40 L32 18" stroke="#0c0d18" strokeWidth={4} fill="none" strokeLinecap="round" />
          </svg>
          {n(5).map((i) => {
            const s = 12 + r() * 8;
            return (
              <div key={i} className="skyr-ghost" style={v({ left: `${8 + i * 18 + r() * 6}%`, top: `${14 + r() * 40}%`, width: `${s}vmin`, height: `${s * 1.1}vmin`, "--d": `${r() * 1.6}s`, "--fx": `${(r() * 2 - 1) * 16}cqw`, "--fy": `${(r() * 2 - 1) * 8}cqh`, "--sp": `${1.6 + r()}s` })}>
                <svg viewBox="0 0 64 70">
                  <path d="M10 50 C10 20 20 6 32 6 C44 6 54 20 54 50 L54 62 Q50 56 46 62 Q42 68 38 62 Q34 56 30 62 Q26 68 22 62 Q18 56 14 62 Q12 64 10 62 Z" fill="rgba(240,244,255,.9)">
                    <animate attributeName="d" dur="0.9s" repeatCount="indefinite" values="M10 50 C10 20 20 6 32 6 C44 6 54 20 54 50 L54 62 Q50 56 46 62 Q42 68 38 62 Q34 56 30 62 Q26 68 22 62 Q18 56 14 62 Q12 64 10 62 Z; M10 50 C10 20 20 6 32 6 C44 6 54 20 54 50 L54 62 Q50 68 46 62 Q42 56 38 62 Q34 68 30 62 Q26 56 22 62 Q18 68 14 62 Q12 60 10 62 Z; M10 50 C10 20 20 6 32 6 C44 6 54 20 54 50 L54 62 Q50 56 46 62 Q42 68 38 62 Q34 56 30 62 Q26 68 22 62 Q18 56 14 62 Q12 64 10 62 Z" />
                  </path>
                  <ellipse cx={24} cy={28} rx={4} ry={6} fill="#1a1c34" />
                  <ellipse cx={40} cy={28} rx={4} ry={6} fill="#1a1c34" />
                  <ellipse cx={32} cy={42} rx={4} ry={5} fill="#1a1c34" />
                </svg>
              </div>
            );
          })}
          <div className="skyr-ghost-boo">
            <svg viewBox="0 0 64 70">
              <path d="M10 50 C10 20 20 6 32 6 C44 6 54 20 54 50 L54 62 Q50 56 46 62 Q42 68 38 62 Q34 56 30 62 Q26 68 22 62 Q18 56 14 62 Q12 64 10 62 Z" fill="rgba(248,250,255,.96)" />
              <ellipse cx={24} cy={28} rx={5} ry={7} fill="#1a1c34" />
              <ellipse cx={40} cy={28} rx={5} ry={7} fill="#1a1c34" />
              <ellipse cx={32} cy={44} rx={7} ry={8} fill="#1a1c34" />
            </svg>
            <span>BOO!</span>
          </div>
          <div className="skyr-gh-fog" />
          <div className="skyr-gh-fog skyr-gh-fog2" />
        </>
      );
    case "sky-campfire":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#050816, #0e1530 55%, #1e1a30)" }} />
          <Stars r={r} count={60} top={60} on />
          <Trees color="#070912" h={34} />
          <div className="skyr-camp-ground" />
          <div className="skyr-camp-glow" />
          <div className="skyr-camp-fire">
            <svg viewBox="0 0 100 100">
              <g className="skyr-flame skyr-flame-a">
                <path d="M50 92 C22 88 22 62 34 46 C36 58 42 60 42 52 C42 38 48 24 56 10 C58 30 76 40 74 64 C80 58 80 50 78 44 C90 60 84 90 50 92 Z" fill="#e2401a" />
              </g>
              <g className="skyr-flame skyr-flame-b">
                <path d="M50 92 C32 90 30 72 38 60 C40 68 46 68 46 62 C46 52 50 42 56 32 C58 46 70 54 68 70 C72 66 72 62 72 58 C78 70 74 90 50 92 Z" fill="#ff8a1a" />
              </g>
              <g className="skyr-flame skyr-flame-c">
                <path d="M50 92 C40 90 38 80 42 72 C44 76 48 76 48 72 C48 66 50 60 54 54 C56 64 62 70 60 80 C62 78 62 76 62 74 C66 82 62 92 50 92 Z" fill="#ffd84a" />
              </g>
              <rect x={20} y={86} width={62} height={8} rx={4} fill="#5a3420" transform="rotate(-12 50 90)" />
              <rect x={18} y={86} width={62} height={8} rx={4} fill="#4a2a18" transform="rotate(12 50 90)" />
              {[14, 26, 74, 86].map((x, i) => (
                <ellipse key={i} cx={x} cy={96} rx={7} ry={4} fill="#5a5a66" />
              ))}
            </svg>
          </div>
          {n(30).map((i) => (
            <span key={i} className="skyr-ember" style={v({ left: `${44 + r() * 12}%`, "--d": `${r() * -3}s`, "--t": `${1.8 + r() * 1.6}s`, "--dx": `${(r() * 2 - 1) * 14}cqw`, "--up": `${-(30 + r() * 30)}cqh` })} />
          ))}
        </>
      );
    case "sky-beach":
      return (
        <>
          <div className="skyr-fill" style={{ background: "linear-gradient(#4ab8ec, #9adcf6 60%, #d8f4fc)" }} />
          <Clouds r={r} count={3} color="#ffffff" top={22} />
          <div className="skyr-beach-sun" />
          <svg viewBox="0 0 30 16" className="skyr-sail">
            <path d="M4 12 L26 12 L23 15 L7 15 Z" fill="#7a4a2a" />
            <path d="M15 12 L15 0 L25 11 Z" fill="#fff" />
            <path d="M14 12 L14 2 L6 11 Z" fill="#f0f0f0" />
          </svg>
          {[0, 1, 2].map((i) => (
            <svg key={i} viewBox="0 0 24 10" className="skyr-gull" style={v({ top: `${12 + i * 7}%`, "--d": `${i * 0.9}s`, "--t": `${6 + i}s`, width: `${10 - i * 1.5}vmin`, height: `${4 - i * 0.6}vmin` })}>
              <path d="M1 6 Q6 0 12 6 Q18 0 23 6" stroke="#3a4048" strokeWidth={1.6} fill="none" strokeLinecap="round">
                <animate attributeName="d" dur="0.6s" repeatCount="indefinite" values="M1 6 Q6 0 12 6 Q18 0 23 6; M1 3 Q6 5 12 6 Q18 5 23 3; M1 6 Q6 0 12 6 Q18 0 23 6" />
              </path>
            </svg>
          ))}
          <div className="skyr-sea">
            {[0, 1, 2].map((i) => (
              <svg key={i} viewBox="0 0 200 20" preserveAspectRatio="none" className="skyr-wave" style={v({ top: `${[8, 34, 60][i]}%`, height: `${[46, 44, 44][i]}%`, "--sp": `${[7, 5, 3.6][i]}s`, "--dir": i % 2 ? "reverse" : "normal" })}>
                <path d="M0 5 Q12.5 1 25 5 T50 5 T75 5 T100 5 T125 5 T150 5 T175 5 T200 5 L200 20 L0 20 Z" fill={["#2a8fcf", "#38a8e0", "#5ac4ee"][i]} />
                <path d="M0 5 Q12.5 1 25 5 T50 5 T75 5 T100 5 T125 5 T150 5 T175 5 T200 5" fill="none" stroke="rgba(255,255,255,.45)" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
              </svg>
            ))}
          </div>
          <div className="skyr-sand" />
          <svg viewBox="0 0 200 20" preserveAspectRatio="none" className="skyr-wash">
            <path d="M0 0 L200 0 L200 9 Q185 13 170 10 T140 11 T110 9 T80 12 T50 10 T20 11 T0 10 Z" fill="rgba(120,210,240,.7)" />
            <path d="M200 9 Q185 13 170 10 T140 11 T110 9 T80 12 T50 10 T20 11 T0 10" fill="none" stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
          <svg viewBox="0 0 60 70" className="skyr-umbrella">
            <path d="M30 14 L33 70" stroke="#f4f4f4" strokeWidth={2.4} />
            <path d="M2 26 C6 8 54 8 58 26 Q51 21 44 26 Q37 21 30 26 Q23 21 16 26 Q9 21 2 26 Z" fill="#e2483a" />
            <path d="M16 26 Q23 21 30 26 C30 14 28 10 30 8 C24 10 18 16 16 26 Z" fill="#fff" />
            <path d="M44 26 Q37 21 30 26 C30 14 32 10 30 8 C36 10 42 16 44 26 Z" fill="#fff" />
          </svg>
          <div className="skyr-bball">
            <svg viewBox="-10 -10 20 20">
              <circle r={9.5} fill="#fff" />
              <path d="M0 -9.5 A9.5 9.5 0 0 1 9.5 0 L0 0 Z" fill="#e2483a" />
              <path d="M0 9.5 A9.5 9.5 0 0 1 -9.5 0 L0 0 Z" fill="#3d8fd4" />
              <path d="M-9.5 0 A9.5 9.5 0 0 1 0 -9.5 L0 0 Z" fill="#f6c343" />
            </svg>
          </div>
        </>
      );
    default:
      void side;
      return null;
  }
}
