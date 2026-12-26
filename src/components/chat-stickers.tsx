/**
 * Chat stickers: goofy road-trip art drawn in SVG, with a white die-cut edge
 * like a real sticker. The "you" ones put the sender's own map avatar in the
 * scene. Each one does a little move when it shows up, and again when tapped.
 */
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { STICKERS, stickerInfo, type StickerInfo } from "@/lib/stickers";
import { paintYouMarker } from "@/lib/you-marker";
import { MyStickerGrid } from "@/components/my-stickers";

const INK = "#1d1b19";
const YELLOW = "#f6c343";
const RED = "#e23d2b";
const BLUE = "#3d8fd4";
const GREEN = "#5bb26a";
const PINK = "#f08fb0";
const ORANGE = "#f08a3c";
const CREAM = "#f7ecd2";
const BROWN = "#8a5a3b";

/** Big outlined words, like a sticker's caption. */
function Word({ y, size = 20, fill = "#fff", rotate = -4, x = 60, children }: { y: number; size?: number; fill?: string; rotate?: number; x?: number; children: ReactNode }) {
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fontSize={size}
      fontWeight={900}
      fontFamily="Outfit, ui-sans-serif, system-ui, sans-serif"
      fill={fill}
      stroke={INK}
      strokeWidth={size * 0.24}
      strokeLinejoin="round"
      paintOrder="stroke"
      letterSpacing={0.4}
      transform={`rotate(${rotate} ${x} ${y})`}
    >
      {children}
    </text>
  );
}

function heart(cx: number, cy: number, s: number) {
  return `M${cx} ${cy + 0.6 * s} C${cx - 1.1 * s} ${cy - 0.1 * s} ${cx - 0.55 * s} ${cy - 0.95 * s} ${cx} ${cy - 0.3 * s} C${cx + 0.55 * s} ${cy - 0.95 * s} ${cx + 1.1 * s} ${cy - 0.1 * s} ${cx} ${cy + 0.6 * s}Z`;
}

/** A four-point sparkle. */
function sparkle(cx: number, cy: number, r: number) {
  const k = r * 0.28;
  return `M${cx} ${cy - r} Q${cx + k} ${cy - k} ${cx + r} ${cy} Q${cx + k} ${cy + k} ${cx} ${cy + r} Q${cx - k} ${cy + k} ${cx - r} ${cy} Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`;
}

function Eye({ x, y, r = 5, look = 0 }: { x: number; y: number; r?: number; look?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#fff" />
      <circle cx={x + look * r * 0.4} cy={y + r * 0.1} r={r * 0.5} fill={INK} stroke="none" />
    </g>
  );
}

const avatarCache = new Map<string, string>();
/** The map avatar as a picture, for the "you" stickers. */
function avatarUrl(icon: string, color: string) {
  const key = `${icon}|${color}`;
  const hit = avatarCache.get(key);
  if (hit) return hit;
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  if (!g) return "";
  paintYouMarker(g, icon, color, 128);
  const url = canvas.toDataURL("image/png");
  avatarCache.set(key, url);
  return url;
}

function Avatar({ url, x, y, size }: { url: string; x: number; y: number; size: number }) {
  return url ? <image href={url} x={x} y={y} width={size} height={size} /> : <circle cx={x + size / 2} cy={y + size / 2} r={size * 0.42} fill={BLUE} />;
}

/** The scenes. Each draws in a 120 × 120 box; strokes are ink unless they say otherwise. */
function art(id: string, me: string): ReactNode {
  switch (id) {
    case "me-hi":
      return (
        <>
          <path d="M96 14 q8 6 6 16 M104 8 q12 10 8 26" fill="none" strokeWidth={3} />
          <path d={sparkle(18, 22, 8)} fill={YELLOW} />
          <path d={sparkle(28, 8, 4)} fill="#fff" />
          <Avatar url={me} x={22} y={18} size={72} />
          <g transform="rotate(22 88 38)">
            <rect x={79} y={30} width={18} height={20} rx={8} fill={YELLOW} />
            <rect x={79} y={17} width={4} height={16} rx={2} fill={YELLOW} />
            <rect x={84} y={14} width={4} height={18} rx={2} fill={YELLOW} />
            <rect x={89} y={15} width={4} height={17} rx={2} fill={YELLOW} />
            <rect x={94} y={19} width={4} height={14} rx={2} fill={YELLOW} />
            <path d="M80 40 q-8 -2 -9 -9" fill={YELLOW} />
          </g>
          <Word y={110} size={26} fill={YELLOW}>
            HI!
          </Word>
        </>
      );
    case "me-omw":
      return (
        <>
          <path d="M2 58 h14 M6 68 h12 M2 78 h14" strokeWidth={3.5} />
          <Avatar url={me} x={40} y={8} size={50} />
          <path d="M16 62 Q18 52 30 52 L44 52 L52 42 L84 42 Q92 42 96 52 L104 56 Q110 58 110 66 L110 76 Q110 82 104 82 L22 82 Q16 82 16 76 Z" fill={RED} />
          <path d="M56 46 L66 46 L66 52 L50 52 Z" fill="#cfe8ff" />
          <rect x={96} y={60} width={10} height={6} rx={2} fill={YELLOW} />
          <circle cx={36} cy={84} r={11} fill="#3a3a3a" />
          <circle cx={36} cy={84} r={4} fill="#ddd" />
          <circle cx={90} cy={84} r={11} fill="#3a3a3a" />
          <circle cx={90} cy={84} r={4} fill="#ddd" />
          <Word y={113} size={22} fill={YELLOW}>
            OMW!
          </Word>
        </>
      );
    case "me-love":
      return (
        <>
          <path d={heart(20, 26, 12)} fill={PINK} />
          <path d={heart(100, 20, 10)} fill={RED} />
          <path d={heart(104, 66, 8)} fill={PINK} />
          <path d={heart(14, 70, 7)} fill={RED} />
          <Avatar url={me} x={24} y={20} size={72} />
          <Word y={111} size={21} fill={PINK}>
            LOVE U
          </Word>
        </>
      );
    case "me-what":
      return (
        <>
          <path d="M14 30 l10 8 M8 54 h12 M16 78 l9 -7 M106 30 l-10 8 M112 54 h-12 M104 78 l-9 -7" strokeWidth={3.5} />
          <Avatar url={me} x={24} y={18} size={72} />
          <Word x={22} y={27} size={24} fill={ORANGE} rotate={-14}>
            ?
          </Word>
          <Word x={100} y={30} size={26} fill={YELLOW} rotate={12}>
            !
          </Word>
          <Word y={111} size={21} fill={ORANGE}>
            WHAT?!
          </Word>
        </>
      );
    case "me-party":
      return (
        <>
          {[
            [14, 20, RED],
            [104, 16, BLUE],
            [12, 62, YELLOW],
            [108, 58, GREEN],
            [30, 6, PINK],
            [92, 84, PINK],
            [20, 88, BLUE],
          ].map(([x, y, fill], i) => (
            <rect key={i} x={Number(x)} y={Number(y)} width={7} height={4} rx={1} fill={String(fill)} strokeWidth={1.5} transform={`rotate(${i * 37} ${Number(x) + 3} ${Number(y) + 2})`} />
          ))}
          <Avatar url={me} x={24} y={24} size={70} />
          <path d="M50 34 L82 28 L74 6 Z" fill={BLUE} />
          <path d="M56 25 L79 21 M63 16 L77 13" stroke={YELLOW} strokeWidth={3} />
          <circle cx={74} cy={6} r={5} fill={PINK} />
          <Word y={111} size={21} fill={YELLOW}>
            PARTY!
          </Word>
        </>
      );
    case "me-sleepy":
      return (
        <>
          <path d="M22 12 A16 16 0 1 0 38 34 A12 12 0 1 1 22 12 Z" fill={YELLOW} />
          <path d={sparkle(48, 10, 4)} fill="#fff" />
          <Avatar url={me} x={20} y={24} size={70} />
          <Word x={82} y={42} size={13} fill="#c9b8ff" rotate={-10}>
            z
          </Word>
          <Word x={93} y={31} size={17} fill="#c9b8ff" rotate={-10}>
            z
          </Word>
          <Word x={104} y={19} size={21} fill="#c9b8ff" rotate={-10}>
            Z
          </Word>
          <Word y={111} size={20} fill="#c9b8ff">
            SLEEPY
          </Word>
        </>
      );
    case "me-brb":
      return (
        <>
          <Avatar url={me} x={32} y={2} size={58} />
          <rect x={14} y={48} width={92} height={46} rx={7} fill="#d9a066" />
          <path d="M18 63 H102 M18 79 H102" stroke="#b07a45" strokeWidth={2} />
          <circle cx={42} cy={49} r={6} fill={YELLOW} />
          <circle cx={80} cy={49} r={6} fill={YELLOW} />
          <Word y={84} size={30} fill="#fff" rotate={-3}>
            BRB
          </Word>
        </>
      );
    case "me-here":
      return (
        <>
          <path d="M60 104 C46 84 22 70 22 46 A38 38 0 0 1 98 46 C98 70 74 84 60 104 Z" fill={RED} />
          <circle cx={60} cy={46} r={30} fill="#fff" />
          <Avatar url={me} x={32} y={18} size={56} />
          <path d={sparkle(12, 18, 7)} fill={YELLOW} />
          <path d={sparkle(108, 26, 6)} fill={YELLOW} />
          <path d={sparkle(104, 84, 4)} fill="#fff" />
          <Word y={113} size={18} fill={YELLOW}>
            MADE IT!
          </Word>
        </>
      );
    case "road-trip":
      return (
        <>
          <rect x={30} y={26} width={28} height={20} rx={4} fill={BROWN} />
          <path d="M38 26 v-5 h12 v5" fill="none" strokeWidth={3} />
          <rect x={60} y={31} width={22} height={15} rx={3} fill={RED} />
          <path d="M26 46 H90" strokeWidth={3.5} />
          <path d="M12 74 L16 56 Q18 48 28 48 L80 48 Q88 48 92 54 L104 62 Q108 64 108 70 L108 78 Q108 84 102 84 L18 84 Q12 84 12 78 Z" fill={BLUE} />
          <path d="M24 56 Q26 52 32 52 L52 52 L52 64 L22 64 Z M58 52 L78 52 Q84 52 88 58 L92 64 L58 64 Z" fill="#cfe8ff" />
          <circle cx={34} cy={86} r={11} fill="#3a3a3a" />
          <circle cx={34} cy={86} r={4} fill="#ddd" />
          <circle cx={86} cy={86} r={11} fill="#3a3a3a" />
          <circle cx={86} cy={86} r={4} fill="#ddd" />
          <Word y={113} size={17} fill={YELLOW}>
            ROAD TRIP!
          </Word>
        </>
      );
    case "hangry": {
      const bits = [];
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI + (Math.PI * i) / 10;
        bits.push(<circle key={i} cx={60 + Math.cos(a) * 44} cy={84 + Math.sin(a) * 44} r={i % 3 === 1 ? 6 : 7} fill={i % 3 === 1 ? RED : GREEN} />);
      }
      return (
        <>
          {bits}
          <path d="M16 84 A44 44 0 0 1 104 84 Z" fill={YELLOW} />
          <circle cx={36} cy={72} r={2} fill={ORANGE} stroke="none" />
          <circle cx={86} cy={68} r={2} fill={ORANGE} stroke="none" />
          <path d="M38 54 L54 61 M82 54 L66 61" strokeWidth={4} />
          <Eye x={47} y={66} r={5} />
          <Eye x={73} y={66} r={5} />
          <rect x={48} y={72} width={24} height={9} rx={2} fill="#fff" />
          <path d="M54 72 v9 M60 72 v9 M66 72 v9" strokeWidth={1.5} />
          <path d="M96 18 q4 6 0 12 M104 20 q-6 2 -12 0 M100 10 v8 M92 26 q6 -2 8 4" stroke={RED} strokeWidth={3.5} fill="none" />
          <Word y={110} size={21} fill={ORANGE}>
            HANGRY
          </Word>
        </>
      );
    }
    case "snack-stop":
      return (
        <g>
          <g transform="rotate(-10 60 60)">
            <rect x={18} y={38} width={84} height={20} rx={10} fill="#d9944d" />
            <rect x={8} y={44} width={104} height={20} rx={10} fill="#c8553d" />
            <path d="M16 50 l8 -4 l8 4 l8 -4 l8 4 l8 -4 l8 4 l8 -4 l8 4 l8 -4 l8 4 l8 -4" fill="none" stroke={YELLOW} strokeWidth={3.5} />
            <rect x={18} y={56} width={84} height={24} rx={12} fill="#e8b26a" />
            <path d="M44 66 q4 -4 8 0 M68 66 q4 -4 8 0" fill="none" strokeWidth={3} />
            <path d="M54 71 q6 6 12 0 Z" fill="#fff" />
            <path d="M58 74 q2 4 4 0" fill={PINK} strokeWidth={1.5} />
          </g>
          <path d={sparkle(102, 22, 7)} fill={YELLOW} />
          <Word y={109} size={16} fill={YELLOW}>
            SNACK STOP
          </Word>
        </g>
      );
    case "lost": {
      const spiral = (cx: number, cy: number) => {
        let d = `M${cx} ${cy}`;
        for (let t = 0; t <= 18; t++) {
          const a = t * 0.7;
          const r = 0.45 * t;
          d += ` L${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
        }
        return d;
      };
      return (
        <>
          <path d="M14 30 L42 36 L42 90 L14 84 Z" fill={CREAM} />
          <path d="M42 36 L70 30 L70 84 L42 90 Z" fill="#e6d29a" />
          <path d="M70 30 L98 36 L98 90 L70 84 Z" fill={CREAM} />
          <path d="M20 76 q10 -10 22 -4 t26 -6 t24 -16" fill="none" stroke={RED} strokeWidth={2.5} strokeDasharray="4 4" />
          <circle cx={30} cy={44} r={5} fill={GREEN} strokeWidth={2} />
          <circle cx={88} cy={76} r={4} fill={GREEN} strokeWidth={2} />
          <circle cx={44} cy={58} r={9} fill="#fff" strokeWidth={2.5} />
          <circle cx={68} cy={56} r={9} fill="#fff" strokeWidth={2.5} />
          <path d={spiral(44, 58)} fill="none" strokeWidth={1.8} />
          <path d={spiral(68, 56)} fill="none" strokeWidth={1.8} />
          <path d="M48 76 q4 -4 8 0 t8 0 t8 0" fill="none" strokeWidth={2.5} />
          <Word x={20} y={24} size={20} fill={YELLOW} rotate={-16}>
            ?
          </Word>
          <Word x={104} y={26} size={22} fill="#fff" rotate={14}>
            ?
          </Word>
          <Word y={112} size={22} fill={BLUE}>
            LOST
          </Word>
        </>
      );
    }
    case "yeehaw":
      return (
        <>
          <path d="M34 76 L34 60 Q34 52 42 52 L48 52 M86 66 L86 52 Q86 44 78 44 L72 44" fill="none" stroke={INK} strokeWidth={18} />
          <path d="M34 76 L34 60 Q34 52 42 52 L48 52 M86 66 L86 52 Q86 44 78 44 L72 44" fill="none" stroke={GREEN} strokeWidth={12} />
          <rect x={44} y={34} width={32} height={62} rx={16} fill={GREEN} />
          <path d="M50 48 l-4 -2 M70 50 l4 -2 M50 80 l-4 1 M71 84 l4 1 M60 92 v4" strokeWidth={2} />
          <circle cx={54} cy={56} r={2.6} fill={INK} stroke="none" />
          <circle cx={66} cy={56} r={2.6} fill={INK} stroke="none" />
          <path d="M51 64 Q60 74 69 64 Z" fill="#fff" />
          <circle cx={49} cy={62} r={2.5} fill={PINK} stroke="none" />
          <circle cx={71} cy={62} r={2.5} fill={PINK} stroke="none" />
          <ellipse cx={60} cy={36} rx={34} ry={8} fill={BROWN} />
          <path d="M42 36 Q42 14 52 16 Q60 22 68 16 Q78 14 78 36 Z" fill={BROWN} />
          <path d="M43 31 H77" stroke={RED} strokeWidth={4} />
          <Word y={112} size={20} fill={ORANGE}>
            YEEHAW!
          </Word>
        </>
      );
    case "lol": {
      const rays = [];
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        const x1 = 60 + Math.cos(a) * 34;
        const y1 = 48 + Math.sin(a) * 34;
        const x2 = 60 + Math.cos(a) * 44;
        const y2 = 48 + Math.sin(a) * 44;
        rays.push(<path key={i} d={`M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`} stroke={ORANGE} strokeWidth={5} />);
      }
      return (
        <>
          {rays}
          <circle cx={60} cy={48} r={30} fill={YELLOW} />
          <path d="M42 40 l8 4 l-8 4 M78 40 l-8 4 l8 4" fill="none" strokeWidth={3.2} />
          <path d="M42 54 Q60 80 78 54 Z" fill="#7a2a1f" />
          <path d="M50 64 Q60 72 70 64 Q64 70 60 70 Q54 70 50 64 Z" fill={PINK} strokeWidth={1.5} />
          <path d="M34 46 q-12 2 -16 12 q8 0 14 -6 Z" fill="#8fd0ff" strokeWidth={2} />
          <path d="M86 46 q12 2 16 12 q-8 0 -14 -6 Z" fill="#8fd0ff" strokeWidth={2} />
          <Word y={112} size={28} fill={YELLOW}>
            LOL
          </Word>
        </>
      );
    }
    case "nope":
      return (
        <>
          <path d="M28 40 L22 14 L46 28 Z M92 40 L98 14 L74 28 Z" fill="#7d838a" />
          <path d="M30 34 L26 20 L40 28 Z M90 34 L94 20 L80 28 Z" fill={PINK} strokeWidth={2} />
          <ellipse cx={60} cy={54} rx={38} ry={32} fill="#9aa0a6" />
          <ellipse cx={60} cy={68} rx={20} ry={14} fill="#fff" />
          <path d="M26 50 Q34 40 48 46 Q60 50 72 46 Q86 40 94 50 Q86 62 72 58 Q60 54 48 58 Q34 62 26 50 Z" fill={INK} />
          <circle cx={44} cy={51} r={5.5} fill="#fff" stroke="none" />
          <circle cx={76} cy={51} r={5.5} fill="#fff" stroke="none" />
          <circle cx={47} cy={52} r={2.6} fill={INK} stroke="none" />
          <circle cx={79} cy={52} r={2.6} fill={INK} stroke="none" />
          <path d="M38 40 L52 43 M68 43 L82 40" strokeWidth={3.5} />
          <ellipse cx={60} cy={64} rx={5} ry={3.5} fill={INK} />
          <path d="M52 76 Q60 71 68 76" fill="none" strokeWidth={3} />
          <Word y={111} size={24} fill={RED}>
            NOPE
          </Word>
        </>
      );
    case "gas-money":
      return (
        <>
          <path d="M76 44 Q96 44 96 60 L96 80 Q96 88 102 88" fill="none" strokeWidth={6} stroke={INK} />
          <path d="M76 44 Q96 44 96 60 L96 80 Q96 88 102 88" fill="none" strokeWidth={3} stroke="#555" />
          <rect x={96} y={84} width={14} height={8} rx={2} fill="#555" />
          <rect x={30} y={18} width={46} height={78} rx={7} fill={RED} />
          <rect x={38} y={26} width={30} height={20} rx={3} fill="#ffe9a8" />
          <text x={53} y={41} textAnchor="middle" fontSize={11} fontWeight={900} fill={INK} stroke="none" fontFamily="Outfit, system-ui, sans-serif">
            $$$
          </text>
          <path d="M42 58 q4 -3 8 0 M58 58 q4 -3 8 0" fill="none" strokeWidth={3} />
          <path d="M44 61 q-1 10 -3 16 M64 61 q1 10 3 16" stroke="#8fd0ff" strokeWidth={4} />
          <path d="M47 76 q6 -6 12 0" fill="none" strokeWidth={3} />
          <rect x={26} y={92} width={54} height={8} rx={3} fill="#555" />
          <Word y={115} size={18} fill={YELLOW}>
            GAS $$?
          </Word>
        </>
      );
    case "wish-here":
      return (
        <>
          <g transform="rotate(-6 60 50)">
            <rect x={12} y={18} width={96} height={64} rx={4} fill={CREAM} />
            <path d="M64 24 V76" stroke="#c9b48a" strokeWidth={2} />
            <rect x={80} y={24} width={22} height={26} rx={1} fill="#fff" strokeWidth={2} strokeDasharray="3 2" />
            <path d={heart(91, 38, 7)} fill={RED} strokeWidth={2} />
            <path d="M20 34 q8 -6 14 0 t14 0 M20 46 q8 -6 14 0 t14 0 M20 58 q8 -6 14 0 t10 0" fill="none" stroke={BLUE} strokeWidth={2.5} />
            <path d="M70 62 H100 M70 70 H96" stroke="#c9b48a" strokeWidth={2} />
          </g>
          <path d={heart(16, 92, 7)} fill={PINK} />
          <Word y={100} size={15} fill={PINK}>
            WISH U WERE
          </Word>
          <Word y={116} size={15} fill={PINK}>
            HERE
          </Word>
        </>
      );
    case "big-mood":
      return (
        <>
          <path d="M30 44 Q16 40 14 24 Q24 30 34 34 Z M90 44 Q104 40 106 24 Q96 30 86 34 Z" fill="#efe4cf" />
          {[
            [34, 40],
            [46, 30],
            [60, 27],
            [74, 30],
            [86, 40],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={13} fill="#4a2c17" />
          ))}
          <ellipse cx={60} cy={60} rx={34} ry={30} fill="#6b4226" />
          <ellipse cx={60} cy={76} rx={18} ry={12} fill="#9a6644" />
          <circle cx={54} cy={76} r={2.4} fill={INK} stroke="none" />
          <circle cx={66} cy={76} r={2.4} fill={INK} stroke="none" />
          <rect x={34} y={48} width={22} height={13} rx={5} fill={INK} />
          <rect x={64} y={48} width={22} height={13} rx={5} fill={INK} />
          <path d="M56 53 H64" strokeWidth={3} />
          <path d="M38 51 l5 0 M68 51 l5 0" stroke="#fff" strokeWidth={2} />
          <path d="M52 86 Q60 90 68 84" fill="none" strokeWidth={3} />
          <Word y={112} size={19} fill={YELLOW}>
            BIG MOOD
          </Word>
        </>
      );
    case "coffee":
      return (
        <>
          <path d="M48 32 q-6 -8 0 -14 q6 -6 0 -14 M62 32 q-6 -8 0 -14 q6 -6 0 -14 M76 32 q-6 -8 0 -14 q6 -6 0 -14" fill="none" stroke="#c9c2b8" strokeWidth={3.5} />
          <rect x={30} y={34} width={60} height={10} rx={4} fill="#fff" />
          <path d="M34 44 L86 44 L80 98 L40 98 Z" fill="#fff" />
          <path d="M36 60 L84 60 L82 80 L38 80 Z" fill={BROWN} />
          <path d="M46 52 q5 3 10 0 M64 52 q5 3 10 0" fill="none" strokeWidth={3} />
          <ellipse cx={60} cy={68} rx={3} ry={4} fill={INK} stroke="none" />
          <Word y={113} size={15} fill={YELLOW}>
            COFFEE PLS
          </Word>
        </>
      );
    case "traffic":
      return (
        <>
          <rect x={56} y={88} width={8} height={12} fill="#555" />
          <rect x={40} y={6} width={40} height={84} rx={10} fill="#2b2b2b" />
          <circle cx={60} cy={26} r={12} fill={RED} />
          <path d="M53 22 l5 2 M67 22 l-5 2" strokeWidth={2.5} />
          <circle cx={55.5} cy={27} r={1.8} fill={INK} stroke="none" />
          <circle cx={64.5} cy={27} r={1.8} fill={INK} stroke="none" />
          <path d="M55 33 q5 -3 10 0" fill="none" strokeWidth={2.5} />
          <circle cx={60} cy={50} r={10} fill="#6b5a20" />
          <circle cx={60} cy={72} r={10} fill="#245a2e" />
          <path d="M22 24 l8 4 M18 40 h10 M98 24 l-8 4 M102 40 h-10" strokeWidth={3.5} />
          <Word y={113} size={15} fill={ORANGE}>
            UGH, TRAFFIC
          </Word>
        </>
      );
    case "squirrel":
      return (
        <>
          <ellipse cx={88} cy={52} rx={18} ry={34} fill="#b8602e" transform="rotate(18 88 52)" />
          <ellipse cx={88} cy={52} rx={9} ry={24} fill="#d9894f" stroke="none" transform="rotate(18 88 52)" />
          <ellipse cx={56} cy={76} rx={20} ry={21} fill="#d47a3f" />
          <ellipse cx={54} cy={80} rx={11} ry={14} fill="#f1c79b" stroke="none" />
          <path d="M40 26 L42 14 L50 24 Z M62 24 L68 12 L72 26 Z" fill="#d47a3f" />
          <circle cx={56} cy={42} r={19} fill="#d47a3f" />
          <circle cx={48} cy={40} r={6.5} fill="#fff" />
          <circle cx={64} cy={40} r={6.5} fill="#fff" />
          <circle cx={48} cy={40} r={2.4} fill={INK} stroke="none" />
          <circle cx={64} cy={40} r={2.4} fill={INK} stroke="none" />
          <circle cx={56} cy={50} r={2.5} fill={INK} stroke="none" />
          <ellipse cx={56} cy={56} rx={3.5} ry={3} fill="#7a2a1f" strokeWidth={2} />
          <ellipse cx={56} cy={74} rx={7} ry={8} fill={BROWN} />
          <path d="M48 70 Q56 60 64 70 Z" fill="#5a3a24" />
          <circle cx={47} cy={74} r={4} fill="#d47a3f" />
          <circle cx={65} cy={74} r={4} fill="#d47a3f" />
          <Word x={24} y={30} size={22} fill={YELLOW} rotate={-12}>
            !!
          </Word>
          <Word y={113} size={17} fill={YELLOW}>
            SQUIRREL!
          </Word>
        </>
      );
    case "bucket-list":
      return (
        <>
          <path d="M34 44 Q60 14 86 44" fill="none" strokeWidth={3} />
          <path d="M30 46 L90 46 L82 96 L38 96 Z" fill="#8fb8de" />
          <ellipse cx={60} cy={46} rx={30} ry={7} fill="#cfe2f3" />
          <path d="M42 62 H78 M44 78 H76" stroke="#6b97c0" strokeWidth={2} />
          <path d="M40 38 L56 56 L98 12" fill="none" stroke={INK} strokeWidth={15} />
          <path d="M40 38 L56 56 L98 12" fill="none" stroke={GREEN} strokeWidth={8} />
          <path d={sparkle(16, 22, 7)} fill={YELLOW} />
          <path d={sparkle(104, 40, 5)} fill={YELLOW} />
          <Word y={113} size={16} fill={YELLOW}>
            BUCKET LIST
          </Word>
        </>
      );
    case "good-morning": {
      const rays = [];
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + (i * Math.PI) / 8;
        rays.push(
          <path
            key={i}
            d={`M${(60 + Math.cos(a) * 30).toFixed(1)} ${(58 + Math.sin(a) * 30).toFixed(1)} L${(60 + Math.cos(a) * 40).toFixed(1)} ${(58 + Math.sin(a) * 40).toFixed(1)}`}
            stroke={ORANGE}
            strokeWidth={4.5}
          />,
        );
      }
      return (
        <>
          {rays}
          <circle cx={60} cy={58} r={24} fill={YELLOW} />
          <path d="M48 54 q4 -4 8 0 M64 54 q4 -4 8 0" fill="none" strokeWidth={3} />
          <path d="M52 62 Q60 70 68 62" fill="none" strokeWidth={3} />
          <path d="M8 96 L38 54 L64 96 Z" fill={GREEN} />
          <path d="M30 65 L38 54 L46 65 L41 62 L38 66 L34 62 Z" fill="#fff" strokeWidth={2} />
          <path d="M48 96 L80 48 L112 96 Z" fill="#3d8f5a" />
          <path d="M72 60 L80 48 L88 60 L84 57 L80 62 L76 57 Z" fill="#fff" strokeWidth={2} />
          <Word y={114} size={14} fill={YELLOW}>
            GOOD MORNING
          </Word>
        </>
      );
    }
    case "on-fire":
      return (
        <>
          <path d="M60 98 C30 98 22 74 30 56 C34 46 40 42 40 32 C48 38 50 46 50 50 C54 38 58 24 54 8 C70 18 78 34 76 50 C80 46 82 40 82 36 C94 50 96 68 90 80 C84 92 72 98 60 98 Z" fill={ORANGE} />
          <path d="M60 94 C42 94 38 80 42 70 C45 63 50 60 50 54 C56 60 56 64 56 66 C60 58 62 50 60 42 C70 50 74 60 72 70 C76 68 78 64 78 62 C84 72 82 82 78 86 C74 92 68 94 60 94 Z" fill={YELLOW} strokeWidth={2.5} />
          <rect x={46} y={66} width={12} height={8} rx={3} fill={INK} />
          <rect x={62} y={66} width={12} height={8} rx={3} fill={INK} />
          <path d="M58 69 H62" strokeWidth={2.5} />
          <path d="M52 80 Q60 86 68 80" fill="none" strokeWidth={3} />
          <Word y={113} size={20} fill={YELLOW}>
            ON FIRE
          </Word>
        </>
      );
    // ---- With you, more
    case "me-thanks":
      return (
        <>
          <path d={heart(16, 22, 9)} fill={PINK} />
          <path d={sparkle(104, 18, 9)} fill={YELLOW} />
          <path d={sparkle(92, 6, 4)} fill="#fff" />
          <Avatar url={me} x={24} y={16} size={72} />
          <Word y={111} size={19} fill={PINK}>
            THANK YOU
          </Word>
        </>
      );
    case "me-sorry":
      return (
        <>
          <path d="M28 20 q-6 10 0 16 q6 -6 0 -16 Z" fill="#9fd3f7" strokeWidth={2} />
          <path d="M96 26 q-5 8 0 13 q5 -5 0 -13 Z" fill="#9fd3f7" strokeWidth={2} />
          <Avatar url={me} x={24} y={18} size={72} />
          <Word y={111} size={22} fill="#9fd3f7">
            SORRY!
          </Word>
        </>
      );
    case "me-yay":
      return (
        <>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i * Math.PI) / 4;
            return <path key={i} d={`M${(60 + Math.cos(a) * 44).toFixed(1)} ${(52 + Math.sin(a) * 44).toFixed(1)} L${(60 + Math.cos(a) * 54).toFixed(1)} ${(52 + Math.sin(a) * 54).toFixed(1)}`} stroke={[YELLOW, PINK, BLUE, GREEN][i % 4]} strokeWidth={5} />;
          })}
          <Avatar url={me} x={24} y={16} size={72} />
          <Word y={111} size={26} fill={YELLOW}>
            YAY!
          </Word>
        </>
      );
    case "me-hungry":
      return (
        <>
          <Avatar url={me} x={10} y={14} size={66} />
          <ellipse cx={88} cy={66} rx={22} ry={8} fill="#fff" />
          <path d="M70 62 q18 -24 36 0 Z" fill={ORANGE} />
          <path d="M78 52 q4 -6 8 0 M88 50 q4 -6 8 0" fill="none" strokeWidth={2} />
          <path d="M96 22 q4 6 0 12 M104 18 q4 6 0 12" fill="none" strokeWidth={2.5} stroke="#bbb" />
          <Word y={111} size={21} fill={ORANGE}>
            HUNGRY
          </Word>
        </>
      );
    case "me-cool":
      return (
        <>
          <path d={sparkle(14, 18, 8)} fill={YELLOW} />
          <path d={sparkle(108, 64, 6)} fill="#fff" />
          <Avatar url={me} x={24} y={16} size={72} />
          <path d="M34 42 h52 l-4 12 q-10 4 -18 -4 h-8 q-8 8 -18 4 Z" fill={INK} />
          <path d="M40 46 l6 -2 M70 46 l6 -2" stroke="#fff" strokeWidth={2} />
          <Word y={111} size={19} fill={BLUE}>
            TOO COOL
          </Word>
        </>
      );
    case "me-cry":
      return (
        <>
          <Avatar url={me} x={24} y={10} size={72} />
          <path d="M30 70 q-8 14 -20 18 q16 4 26 -12 Z M90 70 q8 14 20 18 q-16 4 -26 -12 Z" fill="#9fd3f7" />
          <Word y={111} size={19} fill="#9fd3f7">
            SO SAD
          </Word>
        </>
      );
    case "me-miss":
      return (
        <>
          <path d="M8 40 Q30 20 52 40" fill="none" strokeWidth={3} strokeDasharray="5 6" />
          <path d={heart(16, 22, 8)} fill={PINK} />
          <Avatar url={me} x={36} y={16} size={70} />
          <path d={heart(104, 30, 11)} fill={RED} />
          <Word y={111} size={19} fill={PINK}>
            MISS YOU
          </Word>
        </>
      );
    case "me-gn":
      return (
        <>
          <rect x={4} y={4} width={112} height={88} rx={18} fill="#2b3a6b" />
          <path d="M96 14 A12 12 0 1 0 108 30 A9 9 0 1 1 96 14 Z" fill={YELLOW} strokeWidth={2} />
          <path d={sparkle(20, 18, 5)} fill="#fff" strokeWidth={1.5} />
          <path d={sparkle(80, 10, 3)} fill="#fff" strokeWidth={1.5} />
          <Avatar url={me} x={26} y={20} size={66} />
          <Word y={111} size={18} fill="#c9b8ff">
            GOOD NIGHT
          </Word>
        </>
      );
    case "me-ok":
      return (
        <>
          <Avatar url={me} x={14} y={16} size={68} />
          <circle cx={96} cy={40} r={16} fill={GREEN} />
          <path d="M88 40 l6 6 l11 -12" fill="none" stroke="#fff" strokeWidth={4.5} />
          <Word y={111} size={26} fill={GREEN}>
            OK!
          </Word>
        </>
      );
    case "me-shrug":
      return (
        <>
          <path d="M6 46 l14 -4 l-4 -10 M114 46 l-14 -4 l4 -10" fill="none" strokeWidth={4} />
          <Avatar url={me} x={24} y={14} size={72} />
          <Word x={60} y={14} size={14} fill={YELLOW} rotate={0}>
            ¯\_(ツ)_/¯
          </Word>
          <Word y={111} size={24} fill={YELLOW}>
            IDK
          </Word>
        </>
      );
    case "me-wow":
      return (
        <>
          <path d="M60 2 L66 14 L80 8 L76 22 L90 26 L78 34 L86 46" fill="none" stroke={YELLOW} strokeWidth={4} />
          <path d={sparkle(16, 24, 9)} fill={YELLOW} />
          <Avatar url={me} x={20} y={20} size={70} />
          <Word y={111} size={26} fill={ORANGE}>
            WOW
          </Word>
        </>
      );
    case "me-hug":
      return (
        <>
          <path d={heart(60, 22, 14)} fill={PINK} />
          <Avatar url={me} x={26} y={22} size={68} />
          <path d="M14 66 q-6 -24 18 -26 M106 66 q6 -24 -18 -26" fill="none" stroke={YELLOW} strokeWidth={9} />
          <path d="M14 66 q-6 -24 18 -26 M106 66 q6 -24 -18 -26" fill="none" strokeWidth={2} />
          <Word y={111} size={22} fill={PINK}>
            HUGS
          </Word>
        </>
      );
    // ---- On the road, more
    case "are-we-there":
      return (
        <>
          <rect x={14} y={8} width={92} height={56} rx={6} fill={GREEN} />
          <rect x={20} y={14} width={80} height={44} rx={3} fill="none" stroke="#fff" strokeWidth={2.5} />
          <Word y={34} size={13} rotate={0}>
            ARE WE
          </Word>
          <Word y={52} size={13} rotate={0}>
            THERE YET?
          </Word>
          <path d="M52 64 v34 M68 64 v34" strokeWidth={5} />
          <Word y={113} size={13} fill={YELLOW}>
            NO. NO WE'RE NOT
          </Word>
        </>
      );
    case "pit-stop":
      return (
        <>
          <rect x={14} y={30} width={32} height={60} rx={5} fill={RED} />
          <rect x={20} y={38} width={20} height={16} rx={3} fill="#fff" />
          <path d="M46 48 q16 0 16 14 v14 q0 6 6 6" fill="none" strokeWidth={4} />
          <rect x={64} y={70} width={14} height={20} rx={3} fill="#555" />
          <path d="M74 16 q-12 18 0 26 q12 -8 0 -26 Z" fill={YELLOW} />
          <path d="M96 30 h14 M100 40 h10" strokeWidth={3} />
          <Word y={112} size={20} fill={YELLOW}>
            PIT STOP
          </Word>
        </>
      );
    case "flat-tire":
      return (
        <>
          <path d="M14 82 Q14 52 60 50 Q106 52 106 82 Z" fill="#3a3a3a" />
          <ellipse cx={60} cy={80} rx={46} ry={8} fill="#3a3a3a" />
          <ellipse cx={60} cy={68} rx={18} ry={10} fill="#ddd" />
          <path d="M48 42 l-6 -12 M60 40 v-14 M72 42 l6 -12" stroke={YELLOW} strokeWidth={4} />
          <Word x={60} y={22} size={16} fill={RED} rotate={0}>
            pssss
          </Word>
          <Word y={112} size={20} fill={RED}>
            FLAT TIRE
          </Word>
        </>
      );
    case "motel":
      return (
        <>
          <path d="M60 94 V54" strokeWidth={5} />
          <rect x={14} y={8} width={92} height={48} rx={8} fill="#2b3a6b" />
          <Word y={30} size={17} fill={PINK} rotate={0}>
            MOTEL
          </Word>
          <rect x={26} y={38} width={68} height={14} rx={4} fill={GREEN} />
          <text x={60} y={49} textAnchor="middle" fontSize={10} fontWeight={900} fill="#fff" stroke="none">
            VACANCY
          </text>
          <path d={sparkle(108, 10, 6)} fill={YELLOW} />
          <Word y={112} size={16} fill={PINK}>
            CRASHING HERE
          </Word>
        </>
      );
    case "scenic":
      return (
        <>
          <rect x={6} y={8} width={108} height={74} rx={10} fill="#bfe0ef" />
          <path d="M6 72 L34 34 L54 58 L74 26 L114 72 V82 H6 Z" fill="#7f8fa6" />
          <path d="M66 38 L74 26 L82 38 L78 35 L74 40 L70 35 Z" fill="#fff" strokeWidth={2} />
          <path d="M6 82 Q40 66 60 82 T114 76" fill={GREEN} />
          <circle cx={98} cy={22} r={8} fill={YELLOW} />
          <Word y={110} size={17} fill={GREEN}>
            SCENIC ROUTE
          </Word>
        </>
      );
    case "photo-op":
      return (
        <>
          <rect x={14} y={30} width={92} height={60} rx={10} fill="#4a4a4a" />
          <rect x={40} y={20} width={26} height={14} rx={4} fill="#4a4a4a" />
          <circle cx={60} cy={60} r={21} fill="#9ec7e8" />
          <circle cx={60} cy={60} r={11} fill={INK} />
          <circle cx={55} cy={55} r={4} fill="#fff" stroke="none" />
          <rect x={86} y={38} width={12} height={7} rx={2} fill={YELLOW} />
          <path d="M18 14 l8 8 M34 6 v10 M102 12 l-8 8" stroke={YELLOW} strokeWidth={3.5} />
          <Word y={112} size={20} fill={YELLOW}>
            PHOTO OP!
          </Word>
        </>
      );
    case "detour":
      return (
        <>
          <path d="M60 4 L112 50 L60 96 L8 50 Z" fill={ORANGE} />
          <path d="M40 66 V48 h28 M60 38 l10 10 l-10 10" fill="none" strokeWidth={6} />
          <Word y={113} size={22} fill={ORANGE}>
            DETOUR
          </Word>
        </>
      );
    case "souvenir":
      return (
        <>
          <rect x={22} y={40} width={76} height={52} rx={6} fill={RED} />
          <rect x={16} y={30} width={88} height={16} rx={4} fill={RED} />
          <path d="M60 30 V92" stroke={YELLOW} strokeWidth={8} />
          <path d="M60 30 V92" strokeWidth={2} />
          <path d="M60 30 q-22 -24 -26 -6 q2 8 26 6 q24 2 26 -6 q-4 -18 -26 6 Z" fill={YELLOW} />
          <Word y={113} size={14} fill={YELLOW}>
            GOT YOU A THING
          </Word>
        </>
      );
    // ---- Talk
    case "yes":
      return (
        <>
          <path d={sparkle(16, 18, 8)} fill={YELLOW} />
          <path d={sparkle(106, 86, 7)} fill="#fff" />
          <Word y={70} size={44} fill={GREEN} rotate={-8}>
            YES!
          </Word>
        </>
      );
    case "no":
      return (
        <>
          <circle cx={60} cy={52} r={38} fill={RED} />
          <path d="M34 26 L86 78" stroke="#fff" strokeWidth={10} />
          <Word y={66} size={34} rotate={0}>
            NO
          </Word>
          <Word y={113} size={14} fill={RED}>
            ABSOLUTELY NOT
          </Word>
        </>
      );
    case "omg":
      return (
        <>
          <path d="M60 2 L70 24 L94 14 L86 38 L112 44 L90 58 L104 80 L78 76 L72 100 L60 82 L48 100 L42 76 L16 80 L30 58 L8 44 L34 38 L26 14 L50 24 Z" fill={YELLOW} />
          <Word y={64} size={30} fill={PINK} rotate={-6}>
            OMG
          </Word>
        </>
      );
    case "same":
      return (
        <>
          <rect x={10} y={24} width={46} height={50} rx={12} fill={BLUE} />
          <rect x={64} y={24} width={46} height={50} rx={12} fill={BLUE} />
          <circle cx={26} cy={44} r={4} fill={INK} stroke="none" />
          <circle cx={40} cy={44} r={4} fill={INK} stroke="none" />
          <circle cx={80} cy={44} r={4} fill={INK} stroke="none" />
          <circle cx={94} cy={44} r={4} fill={INK} stroke="none" />
          <path d="M26 58 q7 6 14 0 M80 58 q7 6 14 0" fill="none" strokeWidth={3} />
          <Word y={106} size={28} fill={YELLOW}>
            SAME
          </Word>
        </>
      );
    case "hbd":
      return (
        <>
          <rect x={22} y={50} width={76} height={40} rx={8} fill={PINK} />
          <path d="M22 62 q10 8 19 0 q10 8 19 0 q10 8 19 0 q10 8 19 0" fill="none" stroke="#fff" strokeWidth={4} />
          {[38, 60, 82].map((x) => (
            <g key={x}>
              <rect x={x - 3} y={32} width={6} height={18} rx={2} fill={BLUE} strokeWidth={2} />
              <path d={`M${x} 18 q-6 8 0 12 q6 -4 0 -12 Z`} fill={YELLOW} strokeWidth={2} />
            </g>
          ))}
          <Word y={112} size={15} fill={YELLOW}>
            HAPPY BIRTHDAY
          </Word>
        </>
      );
    case "congrats":
      return (
        <>
          <path d="M16 96 L40 34 L80 74 Z" fill={YELLOW} />
          <path d="M26 72 L50 46 M22 84 L62 58" stroke={PINK} strokeWidth={4} />
          {[
            [70, 14, BLUE],
            [96, 30, PINK],
            [86, 50, GREEN],
            [104, 66, YELLOW],
            [56, 22, RED],
          ].map(([x, y, fill], i) => (
            <rect key={i} x={Number(x)} y={Number(y)} width={8} height={5} rx={1} fill={String(fill)} strokeWidth={1.5} transform={`rotate(${i * 41} ${Number(x) + 4} ${Number(y) + 2})`} />
          ))}
          <path d="M60 30 q16 -20 30 -6 M70 46 q20 -6 26 10" fill="none" stroke={BLUE} strokeWidth={3} />
          <Word y={113} size={18} fill={YELLOW}>
            CONGRATS!
          </Word>
        </>
      );
    case "nice":
      return (
        <>
          <path d="M40 54 h-18 v40 h18 Z" fill={YELLOW} />
          <path d="M40 56 q14 -6 16 -26 q2 -12 10 -10 q8 4 2 30 h26 q10 0 8 10 q4 6 -2 10 q4 8 -4 10 q2 10 -10 10 H40 Z" fill={YELLOW} />
          <path d={sparkle(102, 18, 9)} fill="#fff" />
          <Word y={112} size={24} fill={YELLOW}>
            NICE
          </Word>
        </>
      );
    case "hmm":
      return (
        <>
          <circle cx={60} cy={50} r={36} fill={YELLOW} />
          <circle cx={46} cy={42} r={4} fill={INK} stroke="none" />
          <circle cx={74} cy={42} r={4} fill={INK} stroke="none" />
          <path d="M40 32 l12 -4 M70 28 l12 2" strokeWidth={3} />
          <path d="M48 62 h22" strokeWidth={3} />
          <path d="M44 86 q-8 -16 6 -18 q10 -2 14 6" fill={ORANGE} />
          <Word y={112} size={22} fill={YELLOW}>
            HMM…
          </Word>
        </>
      );
    // ---- Out there
    case "bigfoot-seen":
      return (
        <>
          <rect x={6} y={6} width={108} height={84} rx={8} fill="#3d6b2e" />
          <path d="M14 86 L30 30 L46 86 Z M70 86 L90 22 L110 86 Z" fill="#2c4f22" />
          <path d="M52 86 C46 66 48 44 60 42 C72 44 74 66 68 86 Z" fill={BROWN} />
          <circle cx={60} cy={40} r={9} fill={BROWN} />
          <path d="M54 54 q-10 6 -12 16 M66 54 q10 6 12 16" fill="none" stroke={BROWN} strokeWidth={6} />
          <circle cx={57} cy={38} r={1.6} fill="#fff" stroke="none" />
          <circle cx={63} cy={38} r={1.6} fill="#fff" stroke="none" />
          <circle cx={100} cy={16} r={4} fill={RED} />
          <text x={92} y={30} fontSize={8} fontWeight={900} fill="#fff" stroke="none">
            REC
          </text>
          <Word y={112} size={18} fill={YELLOW}>
            I SAW HIM
          </Word>
        </>
      );
    case "ufo-seen":
      return (
        <>
          <path d="M44 50 L28 96 H92 L76 50 Z" fill="#fff6a8" strokeWidth={0} opacity={0.8} />
          <ellipse cx={60} cy={40} rx={44} ry={13} fill="#a7b0bd" />
          <path d="M38 34 q22 -32 44 0 Z" fill="#9ef0d9" />
          {[26, 44, 60, 76, 94].map((x) => (
            <circle key={x} cx={x} cy={44} r={3} fill={YELLOW} strokeWidth={1.5} />
          ))}
          <path d="M60 80 l-4 8 h8 Z" fill={BROWN} strokeWidth={2} />
          <Word y={113} size={13} fill={GREEN}>
            DID YOU SEE THAT?
          </Word>
        </>
      );
    case "campfire":
      return (
        <>
          <path d="M60 86 C38 86 32 68 40 54 C44 46 50 44 50 34 C58 40 60 46 60 50 C64 40 66 28 62 16 C76 24 84 40 80 56 C86 52 86 46 86 44 C94 56 92 74 84 80 C78 86 70 86 60 86 Z" fill={ORANGE} />
          <path d="M60 84 C48 84 46 74 50 66 C52 62 56 60 56 56 C62 60 62 64 62 66 C66 60 68 54 66 48 C74 54 76 62 74 70 C78 68 78 66 78 64 C82 72 80 78 76 80 C72 84 68 84 60 84 Z" fill={YELLOW} strokeWidth={2.5} />
          <path d="M22 96 L98 82 M22 82 L98 96" stroke={BROWN} strokeWidth={9} />
          <path d="M22 96 L98 82 M22 82 L98 96" strokeWidth={2} />
          <Word y={114} size={18} fill={ORANGE}>
            CAMPFIRE
          </Word>
        </>
      );
    case "smores":
      return (
        <>
          <rect x={22} y={68} width={76} height={18} rx={4} fill="#d9a066" />
          <rect x={28} y={50} width={64} height={18} rx={4} fill={BROWN} />
          <path d="M24 50 q4 -18 36 -18 q32 0 36 18 q-4 6 -10 0 q-6 6 -12 0 q-6 6 -14 0 q-8 6 -14 0 q-6 6 -12 0 q-6 6 -10 0 Z" fill="#fff" />
          <rect x={22} y={14} width={76} height={18} rx={4} fill="#d9a066" />
          <circle cx={46} cy={42} r={3} fill={INK} stroke="none" />
          <circle cx={74} cy={42} r={3} fill={INK} stroke="none" />
          <path d="M54 44 q6 6 12 0" fill="none" strokeWidth={2.5} />
          <Word y={112} size={18} fill={YELLOW}>
            S'MORES?
          </Word>
        </>
      );
    case "storm":
      return (
        <>
          <path d="M24 56 Q8 56 10 40 Q12 26 28 28 Q32 10 54 12 Q72 6 82 22 Q104 18 108 36 Q114 56 92 56 Z" fill="#7f8fa6" />
          <circle cx={44} cy={38} r={3.5} fill={INK} stroke="none" />
          <circle cx={72} cy={38} r={3.5} fill={INK} stroke="none" />
          <path d="M38 30 l10 4 M78 30 l-10 4" strokeWidth={3} />
          <path d="M52 48 q6 -5 12 0" fill="none" strokeWidth={3} />
          <path d="M62 56 L50 76 H62 L54 96 L78 70 H66 L74 56 Z" fill={YELLOW} />
          <path d="M28 64 l-4 10 M40 66 l-4 10 M90 64 l-4 10 M100 66 l-4 10" stroke={BLUE} strokeWidth={3} />
          <Word y={113} size={14} fill={YELLOW}>
            STORM'S COMING
          </Word>
        </>
      );
    case "sunset":
      return (
        <>
          <rect x={6} y={6} width={108} height={86} rx={12} fill="#f7a072" />
          <path d="M6 30 H114 V56 H6 Z" fill="#f08fb0" strokeWidth={0} />
          <circle cx={60} cy={64} r={22} fill={YELLOW} />
          <path d="M6 66 H114 V80 Q114 92 102 92 H18 Q6 92 6 80 Z" fill="#2b3a6b" />
          <path d="M30 74 h18 M58 78 h26 M44 84 h14" stroke={YELLOW} strokeWidth={3} />
          <Word y={113} size={20} fill={ORANGE}>
            SUNSET
          </Word>
        </>
      );
    case "beach":
      return (
        <>
          <rect x={6} y={6} width={108} height={86} rx={12} fill="#bfe0ef" />
          <path d="M6 54 Q30 46 60 54 T114 52 V70 H6 Z" fill={BLUE} strokeWidth={2} />
          <path d="M6 70 H114 V80 Q114 92 102 92 H18 Q6 92 6 80 Z" fill="#f5d99a" />
          <circle cx={92} cy={24} r={10} fill={YELLOW} />
          <path d="M34 86 L46 34" strokeWidth={3} />
          <path d="M20 40 Q46 14 72 40 Z" fill={RED} />
          <path d="M33 40 Q46 20 59 40" fill="none" stroke="#fff" strokeWidth={4} />
          <Word y={113} size={19} fill={BLUE}>
            BEACH DAY
          </Word>
        </>
      );
    case "fishing":
      return (
        <>
          <path d="M14 94 L86 12" strokeWidth={4} stroke={BROWN} />
          <path d="M86 12 Q100 30 96 52" fill="none" strokeWidth={1.5} />
          <path d="M72 56 Q96 40 108 62 Q96 80 72 66 L62 74 L64 61 L62 48 Z" fill={GREEN} />
          <circle cx={98} cy={60} r={3} fill={INK} stroke="none" />
          <path d="M80 58 q4 4 0 8" fill="none" strokeWidth={2} />
          <Word y={112} size={17} fill={GREEN}>
            GONE FISHIN'
          </Word>
        </>
      );
    case "bear-alert":
      return (
        <>
          <path d="M60 4 L114 94 H6 Z" fill={YELLOW} />
          <circle cx={46} cy={46} r={7} fill={INK} />
          <circle cx={74} cy={46} r={7} fill={INK} />
          <circle cx={60} cy={64} r={20} fill={INK} />
          <ellipse cx={60} cy={72} rx={9} ry={6} fill={YELLOW} strokeWidth={0} />
          <circle cx={52} cy={60} r={2.5} fill={YELLOW} stroke="none" />
          <circle cx={68} cy={60} r={2.5} fill={YELLOW} stroke="none" />
          <Word y={115} size={22} fill={YELLOW}>
            BEAR!
          </Word>
        </>
      );
    case "stars":
      return (
        <>
          <rect x={6} y={6} width={108} height={86} rx={12} fill="#1f2a4d" />
          {[
            [24, 22, 6],
            [56, 14, 4],
            [92, 26, 7],
            [74, 46, 4],
            [38, 50, 5],
            [100, 64, 3],
            [18, 70, 3],
          ].map(([x, y, r], i) => (
            <path key={i} d={sparkle(x, y, r)} fill={i % 2 ? "#fff" : YELLOW} strokeWidth={1.5} />
          ))}
          <path d="M24 22 L38 50 L74 46 L92 26" fill="none" stroke="#c9b8ff" strokeWidth={1.5} strokeDasharray="3 4" />
          <path d="M6 80 Q34 70 60 80 T114 78 V80 Q114 92 102 92 H18 Q6 92 6 80 Z" fill="#2c4f22" />
          <Word y={113} size={17} fill="#c9b8ff">
            STARGAZING
          </Word>
        </>
      );
    // ---- Seasonal events (hunt-events.ts): earned, not picked
    case "ev-deep-freeze":
      return (
        <>
          <rect x={8} y={8} width={104} height={84} rx={14} fill="#dbe9f4" />
          <path d="M8 22 h104" stroke="#fff" strokeWidth={6} />
          {[16, 30, 44, 58, 72, 86, 100].map((x, i) => (
            <path key={x} d={`M${x} 18 l4 ${10 + (i % 3) * 6} l4 -${10 + (i % 3) * 6} Z`} fill="#bfe3ff" strokeWidth={2} />
          ))}
          <path d="M60 32 v40 M43 42 l34 20 M77 42 l-34 20" stroke="#3d8fd4" strokeWidth={5} />
          <path d="M60 32 l-5 -5 M60 32 l5 -5 M60 72 l-5 5 M60 72 l5 5" stroke="#3d8fd4" strokeWidth={3} />
          <Word y={112} size={17} fill="#bfe3ff">
            DEEP FREEZE
          </Word>
        </>
      );
    case "ev-ice-out":
      return (
        <>
          <rect x={6} y={30} width={108} height={62} rx={12} fill="#3d7fb0" />
          <path d="M6 44 L38 40 L30 56 L6 58 Z M86 40 L114 44 L114 60 L92 58 Z" fill="#eaf6ff" strokeWidth={2.5} />
          <path d="M40 92 C40 60 46 28 62 22 C78 18 86 30 80 40 C76 46 70 44 68 52 L70 92 Z" fill={GREEN} />
          <circle cx={68} cy={32} r={4} fill="#fff" />
          <circle cx={69} cy={32} r={2} fill={INK} stroke="none" />
          <path d="M74 40 q4 2 8 0" fill="none" strokeWidth={2.5} />
          <path d="M28 70 q8 -6 16 0 M78 74 q8 -6 16 0" fill="none" stroke="#fff" strokeWidth={3} />
          <Word y={113} size={20} fill="#bfe3ff">
            ICE OUT
          </Word>
        </>
      );
    case "ev-peepers":
      return (
        <>
          <ellipse cx={56} cy={70} rx={34} ry={22} fill={GREEN} />
          <circle cx={40} cy={46} r={11} fill={GREEN} />
          <circle cx={68} cy={46} r={11} fill={GREEN} />
          <circle cx={40} cy={46} r={5} fill={INK} stroke="none" />
          <circle cx={68} cy={46} r={5} fill={INK} stroke="none" />
          <ellipse cx={54} cy={78} rx={16} ry={10} fill="#f7ecd2" />
          <path d="M40 66 q14 8 28 0" fill="none" strokeWidth={3} />
          <path d="M92 26 v20 a5 5 0 1 1 -3 -4 v-14 l12 -4 v16 a5 5 0 1 1 -3 -4 v-12 Z" fill={YELLOW} strokeWidth={2} />
          <path d={sparkle(18, 22, 5)} fill="#fff" />
          <Word y={112} size={18} fill={GREEN}>
            PEEP PEEP
          </Word>
        </>
      );
    case "ev-fireflies":
      return (
        <>
          <rect x={6} y={6} width={108} height={88} rx={14} fill="#2b3a24" />
          <rect x={38} y={24} width={44} height={58} rx={10} fill="#ffffff22" stroke="#f4e9a8" strokeWidth={3} />
          <rect x={34} y={16} width={52} height={10} rx={3} fill={BROWN} />
          {[
            [50, 44],
            [66, 52],
            [56, 64],
            [70, 70],
            [48, 74],
            [20, 30],
            [98, 40],
            [96, 78],
          ].map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r={7} fill="#f4e9a855" stroke="none" />
              <circle cx={x} cy={y} r={3} fill="#f4e9a8" strokeWidth={1} />
            </g>
          ))}
          <Word y={113} size={17} fill="#f4e9a8">
            FIREFLIES
          </Word>
        </>
      );
    case "ev-dog-days":
      return (
        <>
          <rect x={6} y={6} width={108} height={86} rx={14} fill="#f6e2c4" />
          <circle cx={88} cy={28} r={14} fill={YELLOW} />
          <path d="M88 6 v6 M88 44 v6 M66 28 h6 M104 28 h6 M72 12 l4 4 M100 40 l4 4 M104 12 l-4 4" stroke={ORANGE} strokeWidth={3} />
          <path d="M6 76 Q40 60 60 70 T114 66 V92 H6 Z" fill="#e8b97a" strokeWidth={2} />
          <path d="M34 82 V44 a6 6 0 0 1 12 0 V82 M34 62 h-8 v-12 a4 4 0 0 1 8 0 M46 56 h8 v-14 a4 4 0 0 1 8 0" fill={GREEN} strokeWidth={3} />
          <path d="M34 82 V44 a6 6 0 0 1 12 0 V82 Z" fill={GREEN} />
          <Word y={113} size={19} fill={ORANGE}>
            DOG DAYS
          </Word>
        </>
      );
    case "ev-harvest-moon":
      return (
        <>
          <rect x={6} y={6} width={108} height={86} rx={14} fill="#3a2a4f" />
          <circle cx={60} cy={44} r={28} fill="#f7a03c" />
          <circle cx={50} cy={36} r={5} fill="#e88a2a" strokeWidth={1.5} />
          <circle cx={70} cy={52} r={4} fill="#e88a2a" strokeWidth={1.5} />
          {[14, 28, 42, 78, 92, 106].map((x, i) => (
            <g key={x}>
              <path d={`M${x} 92 V${58 + (i % 2) * 6}`} stroke="#c9a23a" strokeWidth={4} />
              <path d={`M${x} ${66 + (i % 2) * 6} l-7 -6 M${x} ${74 + (i % 2) * 6} l7 -6`} stroke="#c9a23a" strokeWidth={3} />
            </g>
          ))}
          <Word y={113} size={15} fill="#f7a03c">
            HARVEST MOON
          </Word>
        </>
      );
    case "ev-leaf-peeping":
      return (
        <>
          {[
            [26, 30, RED, -20],
            [92, 26, ORANGE, 25],
            [60, 18, YELLOW, 5],
            [18, 70, ORANGE, -40],
            [100, 70, RED, 40],
          ].map(([x, y, fill, r], i) => (
            <path
              key={i}
              d="M0 -16 L4 -6 L14 -8 L8 0 L14 6 L4 6 L0 16 L-4 6 L-14 6 L-8 0 L-14 -8 L-4 -6 Z"
              fill={String(fill)}
              strokeWidth={2}
              transform={`translate(${x} ${y}) rotate(${r})`}
            />
          ))}
          <path d="M34 92 C34 58 44 40 60 40 C76 40 86 58 86 92 Z" fill={BROWN} />
          <circle cx={52} cy={58} r={4} fill="#fff" />
          <circle cx={68} cy={58} r={4} fill="#fff" />
          <circle cx={53} cy={58} r={2} fill={INK} stroke="none" />
          <circle cx={69} cy={58} r={2} fill={INK} stroke="none" />
          <Word y={112} size={15} fill={ORANGE}>
            LEAF PEEPING
          </Word>
        </>
      );
    case "ev-long-nights":
      return (
        <>
          <rect x={6} y={6} width={108} height={86} rx={14} fill="#1f2a4d" />
          {[
            [20, 16, 46, 42],
            [56, 10, 86, 40],
            [80, 30, 104, 54],
          ].map(([x1, y1, x2, y2], i) => (
            <g key={i}>
              <path d={`M${x1} ${y1} L${x2} ${y2}`} stroke="#dcd6ff" strokeWidth={2} opacity={0.7} />
              <circle cx={x2} cy={y2} r={4} fill="#fff" strokeWidth={1.5} />
            </g>
          ))}
          {[
            [18, 60],
            [40, 72],
            [98, 74],
            [70, 64],
          ].map(([x, y], i) => (
            <path key={i} d={sparkle(x, y, 3)} fill="#fff" strokeWidth={1} />
          ))}
          <path d="M6 82 L30 64 L48 78 L70 58 L92 76 L114 66 V80 Q114 92 102 92 H18 Q6 92 6 80 Z" fill="#0f1730" />
          <Word y={113} size={17} fill="#dcd6ff">
            LONG NIGHTS
          </Word>
        </>
      );
    case "ev-latkes":
      return (
        <>
          <ellipse cx={60} cy={80} rx={46} ry={12} fill="#fff" />
          {[70, 60, 50].map((y, i) => (
            <g key={y}>
              <ellipse cx={60} cy={y} rx={34 - i * 2} ry={10} fill="#d9a066" />
              <path d={`M${36 + i * 2} ${y - 2} l4 2 M${52} ${y - 6} l5 2 M${70} ${y - 4} l4 -2 M${80 - i * 2} ${y} l3 2`} stroke="#a8692f" strokeWidth={2} />
            </g>
          ))}
          <path d="M44 42 q16 -12 32 0 q-16 6 -32 0 Z" fill="#fff" strokeWidth={2.5} />
          <circle cx={92} cy={34} r={12} fill="#f3d6a8" />
          <path d="M84 30 q8 -6 16 0" fill="none" stroke="#c98a3a" strokeWidth={2} />
          <Word y={112} size={22} fill={YELLOW}>
            LATKES!
          </Word>
        </>
      );
    case "ev-menorah":
      return (
        <>
          <rect x={6} y={6} width={108} height={86} rx={14} fill="#1f3a6e" />
          <path d="M60 84 V52 M44 84 h32 M18 50 Q18 70 60 70 Q102 70 102 50 M30 50 Q30 64 60 64 Q90 64 90 50 M42 50 Q42 58 60 58 Q78 58 78 50" fill="none" stroke="#f6e7a8" strokeWidth={3} />
          {[18, 30, 42, 50, 70, 78, 90, 102].map((x, i) => (
            <g key={i}>
              <rect x={x - 2.5} y={36} width={5} height={14} rx={1} fill="#fff" strokeWidth={1} />
              <path d={`M${x} 26 C${x - 4} 31 ${x - 3} 35 ${x} 35 C${x + 3} 35 ${x + 4} 31 ${x} 26 Z`} fill="#ffcf4a" strokeWidth={1} />
            </g>
          ))}
          <rect x={57.5} y={28} width={5} height={24} rx={1} fill="#fff" strokeWidth={1} />
          <path d="M60 16 C56 21 57 27 60 27 C63 27 64 21 60 16 Z" fill="#ffcf4a" strokeWidth={1} />
          <Word y={112} size={14} fill="#f6e7a8">
            HAPPY HANUKKAH
          </Word>
        </>
      );
    // Sky reactions: a round window on the sky, with what's about to play across the chat.
    case "sky-storm":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#2b3150" />
          <ellipse cx={46} cy={40} rx={26} ry={13} fill="#5a6078" strokeWidth={2} />
          <ellipse cx={74} cy={34} rx={24} ry={12} fill="#6c7390" strokeWidth={2} />
          <path d="M64 44 L50 70 L62 70 L54 92 L78 60 L65 60 L74 44 Z" fill={YELLOW} strokeWidth={2.5} />
          <path d="M30 60 l-4 10 M38 66 l-4 10 M86 62 l-4 10" stroke="#9fb6e0" strokeWidth={2} />
          <Word y={114} size={20} fill={YELLOW}>STORM!</Word>
        </>
      );
    case "sky-morning":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#ffcf7a" />
          <path d="M14 70 A46 46 0 0 0 106 70 Z" fill="#f08a3c" strokeWidth={0} />
          {[...Array(9)].map((_, i) => (
            <path key={i} d={`M60 74 L${60 + 44 * Math.cos(Math.PI + (i * Math.PI) / 8)} ${74 + 44 * Math.sin(Math.PI + (i * Math.PI) / 8)}`} stroke="#fff3c4" strokeWidth={3} />
          ))}
          <circle cx={60} cy={74} r={18} fill={YELLOW} />
          <path d="M16 80 q22 -12 44 0 q22 12 44 0 L104 96 Q60 110 16 96 Z" fill="#7a5a8c" strokeWidth={2} />
          <Word y={114} size={15} fill="#fff3c4">GOOD MORNING</Word>
        </>
      );
    case "sky-night":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#1b2350" />
          <path d="M70 24 a24 24 0 1 0 14 40 a19 19 0 1 1 -14 -40 Z" fill="#f6eab0" strokeWidth={2} />
          {[
            [32, 36],
            [40, 68],
            [86, 30],
            [92, 66],
            [28, 54],
          ].map(([x, y], i) => (
            <path key={i} d={sparkle(x!, y!, 4)} fill="#fff" strokeWidth={1} />
          ))}
          <Word y={114} size={16} fill="#f6eab0">GOOD NIGHT</Word>
        </>
      );
    case "sky-meteors":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#141a3a" />
          {[
            [36, 30, 22],
            [70, 24, 30],
            [44, 60, 18],
            [84, 52, 20],
          ].map(([x, y, l], i) => (
            <path key={i} d={`M${x} ${y} l${l} ${l * 0.55}`} stroke={i === 1 ? YELLOW : "#cfe0ff"} strokeWidth={i === 1 ? 4 : 2.5} />
          ))}
          <circle cx={100} cy={40} r={5} fill={YELLOW} strokeWidth={1.5} />
          <Word y={114} size={18} fill="#cfe0ff">WISH!</Word>
        </>
      );
    case "sky-zoom":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#0d0f26" />
          <ellipse cx={60} cy={54} rx={40} ry={14} transform="rotate(-25 60 54)" fill="#6b5aa8" opacity={0.85} strokeWidth={0} />
          <ellipse cx={60} cy={54} rx={22} ry={7} transform="rotate(-25 60 54)" fill="#f3e2b8" strokeWidth={0} />
          <circle cx={34} cy={80} r={10} fill={BLUE} strokeWidth={2} />
          <path d="M28 78 q4 -4 8 0 q2 4 6 2" fill="none" stroke={GREEN} strokeWidth={2} />
          {[
            [86, 26],
            [24, 32],
            [94, 76],
          ].map(([x, y], i) => (
            <path key={i} d={sparkle(x!, y!, 3.5)} fill="#fff" strokeWidth={1} />
          ))}
          <Word y={114} size={16} fill="#e7dcff">WAY OUT</Word>
        </>
      );
    case "sky-fireworks":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#1a1838" />
          {[
            [44, 44, RED],
            [78, 38, YELLOW],
            [64, 70, PINK],
          ].map(([x, y, c], k) => (
            <g key={k}>
              {[...Array(10)].map((_, i) => {
                const a = (i / 10) * Math.PI * 2;
                return <path key={i} d={`M${Number(x) + 5 * Math.cos(a)} ${Number(y) + 5 * Math.sin(a)} L${Number(x) + 15 * Math.cos(a)} ${Number(y) + 15 * Math.sin(a)}`} stroke={String(c)} strokeWidth={2.5} />;
              })}
            </g>
          ))}
          <Word y={114} size={18} fill={YELLOW}>YAY!</Word>
        </>
      );
    case "sky-aurora":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#0f1a33" />
          <path d="M16 60 C34 28 52 62 68 32 S98 40 104 30 L104 46 C90 56 80 44 68 58 S36 50 16 76 Z" fill="#5be3a2" opacity={0.85} strokeWidth={0} />
          <path d="M20 48 C38 22 58 50 74 24 S96 28 100 22 L100 32 C88 40 78 32 70 44 S40 40 20 60 Z" fill="#b47bf0" opacity={0.7} strokeWidth={0} />
          <path d="M18 86 L36 70 L52 82 L70 66 L90 80 L102 72 L100 90 Q60 104 20 92 Z" fill="#14202e" strokeWidth={2} />
          <Word y={114} size={18} fill="#bdf5d8">AURORA</Word>
        </>
      );
    case "sky-rainbow":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#9fd4f5" />
          {[RED, ORANGE, YELLOW, GREEN, BLUE, "#7a5ad0"].map((c, i) => (
            <path key={i} d={`M${22 + i * 5} 76 A${38 - i * 5} ${38 - i * 5} 0 0 1 ${98 - i * 5} 76`} fill="none" stroke={c} strokeWidth={5} />
          ))}
          <ellipse cx={30} cy={78} rx={16} ry={9} fill="#fff" strokeWidth={2} />
          <ellipse cx={92} cy={78} rx={16} ry={9} fill="#fff" strokeWidth={2} />
          <Word y={114} size={17} fill="#fff">RAINBOW</Word>
        </>
      );
    case "sky-snow":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#b9c8dc" />
          <path d="M16 78 Q38 66 60 76 Q82 66 104 78 L100 92 Q60 104 20 92 Z" fill="#fff" strokeWidth={2} />
          {[
            [36, 34, 6],
            [64, 26, 8],
            [86, 44, 5],
            [48, 56, 5],
            [74, 60, 6],
          ].map(([x, y, s], i) => (
            <g key={i} stroke="#fff" strokeWidth={2}>
              <path d={`M${x! - s!} ${y} L${x! + s!} ${y} M${x} ${y! - s!} L${x} ${y! + s!} M${x! - s! * 0.7} ${y! - s! * 0.7} L${x! + s! * 0.7} ${y! + s! * 0.7} M${x! - s! * 0.7} ${y! + s! * 0.7} L${x! + s! * 0.7} ${y! - s! * 0.7}`} />
            </g>
          ))}
          <Word y={114} size={16} fill="#fff">SNOW DAY</Word>
        </>
      );
    case "sky-whirlwind":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#e2c99a" />
          <path d="M30 30 Q60 22 90 30 Q62 40 40 42 Q64 50 80 52 Q60 60 50 62 Q60 70 64 80" fill="none" stroke="#fff" strokeWidth={5} />
          <ellipse cx={34} cy={60} rx={7} ry={4} fill={RED} transform="rotate(-30 34 60)" strokeWidth={1.5} />
          <ellipse cx={88} cy={66} rx={7} ry={4} fill={ORANGE} transform="rotate(40 88 66)" strokeWidth={1.5} />
          <Word y={114} size={15} fill="#fff">WHIRLWIND</Word>
        </>
      );
    case "sky-saturn":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#141436" />
          <circle cx={60} cy={54} r={20} fill="#e2c48a" strokeWidth={2.5} />
          <path d="M44 48 h32 M42 56 h36" stroke="#c49458" strokeWidth={3} />
          <ellipse cx={60} cy={56} rx={40} ry={10} fill="none" stroke="#f0dcae" strokeWidth={4} transform="rotate(-14 60 56)" />
          <path d={sparkle(26, 30, 4)} fill="#fff" strokeWidth={1} />
          <Word y={114} size={18} fill="#f0dcae">SATURN</Word>
        </>
      );
    case "sky-eclipse":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#0f1430" />
          <circle cx={60} cy={50} r={26} fill="#fff6c8" strokeWidth={0} />
          <circle cx={63} cy={50} r={24} fill="#0b0c14" strokeWidth={2} />
          <circle cx={84} cy={38} r={3.5} fill="#fff" strokeWidth={0} />
          <Word y={114} size={18} fill="#fff6c8">ECLIPSE</Word>
        </>
      );
    case "sky-ufo":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#131a3a" />
          <path d="M44 50 L28 94 L92 94 L76 50 Z" fill="#bfffe0" opacity={0.55} strokeWidth={0} />
          <ellipse cx={60} cy={34} rx={14} ry={11} fill="#8fd8e8" strokeWidth={2.5} />
          <ellipse cx={60} cy={44} rx={32} ry={10} fill="#b8c0ca" strokeWidth={2.5} />
          {[38, 50, 62, 74, 84].map((x) => (
            <circle key={x} cx={x} cy={45} r={2.5} fill={YELLOW} strokeWidth={1} />
          ))}
          <Word y={114} size={20} fill="#bfffe0">UFO!</Word>
        </>
      );
    case "sky-love":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#ffb3c8" />
          <path d={heart(60, 58, 30)} fill={RED} />
          <path d={heart(30, 36, 10)} fill="#fff" />
          <path d={heart(92, 34, 8)} fill="#fff" />
          <Word y={114} size={18} fill="#fff">LOVE</Word>
        </>
      );
    case "sky-confetti":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#fff2d6" />
          {[
            [30, 34, RED],
            [48, 24, BLUE],
            [72, 30, GREEN],
            [88, 46, YELLOW],
            [40, 58, PINK],
            [64, 52, "#c08aff"],
            [82, 70, RED],
            [30, 74, BLUE],
          ].map(([x, y, c], i) => (
            <rect key={i} x={Number(x)} y={Number(y)} width={7} height={11} fill={String(c)} transform={`rotate(${i * 37} ${x} ${y})`} strokeWidth={1.5} />
          ))}
          <Word y={114} size={18} fill={ORANGE}>PARTY!</Word>
        </>
      );
    case "sky-fuming":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#7a1e12" />
          <path d="M18 92 L48 46 L56 50 L64 44 L72 50 L102 92 Z" fill="#2a1410" strokeWidth={2.5} />
          <ellipse cx={60} cy={46} rx={10} ry={5} fill="#ffb43a" strokeWidth={0} />
          <circle cx={50} cy={28} r={9} fill="#4a3434" strokeWidth={2} />
          <circle cx={66} cy={20} r={11} fill="#5a4040" strokeWidth={2} />
          <Word y={114} size={18} fill="#ffb43a">FUMING</Word>
        </>
      );
    case "sky-drizzle":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#7c8698" />
          <circle cx={60} cy={54} r={46} fill="#5b6474" opacity={0.35} strokeWidth={0} />
          {[36, 46, 56, 66, 76, 84].map((x, i) => (
            <path key={x} d={`M${x} ${58 + (i % 2) * 6} l-3 ${10 + (i % 3) * 3}`} stroke="#dbe6f8" strokeWidth={2.5} />
          ))}
          <path d="M30 50 C22 50 20 38 30 36 C30 24 46 20 52 28 C56 18 76 18 78 32 C90 30 94 46 84 50 Z" fill="#9aa3b2" strokeWidth={2.5} />
          <path d="M34 46 C30 46 30 40 36 40" fill="none" stroke="#c4ccd8" strokeWidth={2} />
          <ellipse cx={60} cy={92} rx={26} ry={5} fill="#5b6474" strokeWidth={2} />
          <ellipse cx={52} cy={92} rx={6} ry={1.6} fill="none" stroke="#dbe6f8" strokeWidth={1.5} />
          <ellipse cx={70} cy={91} rx={4} ry={1.2} fill="none" stroke="#dbe6f8" strokeWidth={1.5} />
          <Word y={114} size={15} fill="#e3ebf6">RAIN ON ME</Word>
        </>
      );
    case "sky-heat":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#ffc861" />
          <circle cx={60} cy={44} r={22} fill="#fff0a0" strokeWidth={2.5} />
          {[66, 74, 82].map((y) => (
            <path key={y} d={`M26 ${y} q8 -5 16 0 q8 5 16 0 q8 -5 16 0 q8 5 16 0`} fill="none" stroke="#e2602a" strokeWidth={2.5} />
          ))}
          <Word y={114} size={18} fill="#fff0a0">SO HOT</Word>
        </>
      );
    case "sky-bigfoot":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#b8664e" />
          <circle cx={84} cy={34} r={10} fill="#fff1c0" strokeWidth={2} />
          <path d="M14 82 L24 64 L30 74 L38 58 L46 76 L58 60 L70 78 L80 62 L90 76 L104 66 L104 96 Q60 106 16 96 Z" fill="#120c14" strokeWidth={2} />
          <path d="M54 40 c4 0 6 3 6 6 l1 3 c4 1 6 4 7 9 l2 10 -3 0 -2 -8 0 8 1 10 3 9 -5 1 -3 -8 -2 -7 -2 0 -1 8 -2 7 -5 -1 3 -9 0 -9 -2 -7 -3 9 -3 -1 2 -12 c1 -5 3 -8 7 -9 l0 -3 c0 -3 2 -6 6 -6 z" fill="#120c14" strokeWidth={0} />
          <Word y={114} size={16} fill="#fff1c0">I SAW IT</Word>
        </>
      );
    case "sky-bats":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#3b2050" />
          <circle cx={60} cy={50} r={24} fill="#f1e4b0" strokeWidth={2} />
          {[
            [44, 42, 1],
            [70, 56, 0.8],
            [80, 34, 0.6],
          ].map(([x, y, s], i) => (
            <path key={i} transform={`translate(${x} ${y}) scale(${s})`} d="M-14 0 C-10 -6 -5 -6 -3 -2 C-1 -4 1 -4 3 -2 C5 -6 10 -6 14 0 C10 -1 7 1 6 4 C3 2 1 3 0 5 C-1 3 -3 2 -6 4 C-7 1 -10 -1 -14 0 Z" fill="#0d0814" strokeWidth={0} />
          ))}
          <Word y={114} size={20} fill="#f1e4b0">BATS!</Word>
        </>
      );
    case "sky-tumbleweed":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#f2d2a2" />
          <path d="M14 76 Q60 66 106 76 L104 92 Q60 104 16 92 Z" fill="#e0a95e" strokeWidth={2} />
          <g fill="none" stroke="#7a5a30" strokeWidth={2}>
            <circle cx={58} cy={58} r={16} />
            <ellipse cx={58} cy={58} rx={16} ry={9} transform="rotate(30 58 58)" />
            <ellipse cx={58} cy={58} rx={16} ry={9} transform="rotate(-40 58 58)" />
            <ellipse cx={58} cy={58} rx={9} ry={16} />
          </g>
          <path d="M22 50 h14 M26 58 h10 M24 66 h8" stroke="#b88a54" strokeWidth={2} />
          <Word y={114} size={15} fill="#7a5a30">CRICKETS</Word>
        </>
      );
    case "sky-mindblown":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#1e1440" />
          {[...Array(12)].map((_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return <path key={i} d={`M${60 + 12 * Math.cos(a)} ${52 + 12 * Math.sin(a)} L${60 + 34 * Math.cos(a)} ${52 + 34 * Math.sin(a)}`} stroke={i % 2 ? YELLOW : PINK} strokeWidth={3} />;
          })}
          <circle cx={60} cy={52} r={11} fill="#fff8d8" strokeWidth={2} />
          <Word y={114} size={18} fill={YELLOW}>WHOA</Word>
        </>
      );
    case "sky-wish":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#14204a" />
          <path d="M22 30 L74 58" stroke="#fffbe8" strokeWidth={3} />
          <path d={sparkle(78, 60, 9)} fill={YELLOW} strokeWidth={2} />
          {[[30, 70], [92, 32], [46, 86]].map(([x, y], i) => (
            <path key={i} d={sparkle(x!, y!, 3)} fill="#fff" strokeWidth={1} />
          ))}
          <Word y={114} size={16} fill="#fffbe8">MAKE A WISH</Word>
        </>
      );
    case "sky-thinking":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#2a1b4a" />
          <path d="M60 80 L36 56 L36 40 L46 32 L60 42 L74 32 L84 40 L84 56 Z" fill="none" stroke="#ffd6f0" strokeWidth={1.5} />
          {[[60, 80], [36, 56], [36, 40], [46, 32], [60, 42], [74, 32], [84, 40], [84, 56]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={3.2} fill="#fff" strokeWidth={1} />
          ))}
          <Word y={114} size={14} fill="#ffd6f0">THINKING OF U</Word>
        </>
      );
    case "sky-highfive":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#23306a" />
          <path d="M18 34 L52 52" stroke={YELLOW} strokeWidth={3.5} />
          <path d="M102 34 L68 52" stroke="#9fe0ff" strokeWidth={3.5} />
          <path d={sparkle(60, 56, 14)} fill="#fff8d8" strokeWidth={2} />
          <Word y={114} size={18} fill={YELLOW}>HIGH FIVE</Word>
        </>
      );
    case "sky-laugh":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#2a2c66" />
          <circle cx={60} cy={52} r={28} fill="#f6eab0" strokeWidth={2.5} />
          <path d="M44 46 q5 -6 10 0 M66 46 q5 -6 10 0" fill="none" stroke={INK} strokeWidth={3} />
          <path d="M46 56 Q60 74 74 56 Z" fill="#7a3a2a" strokeWidth={2.5} />
          <path d="M38 50 q-3 6 0 10 M82 50 q3 6 0 10" fill="none" stroke="#7fc8ff" strokeWidth={3} />
          <Word y={114} size={20} fill="#f6eab0">HAHA</Word>
        </>
      );
    case "sky-sigh":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#7c8698" />
          <path d="M20 82 L20 70 L30 70 L30 60 L40 60 L40 72 L54 72 L54 56 L64 56 L64 70 L78 70 L78 62 L90 62 L90 82 Z" fill="#3a4252" strokeWidth={2} />
          {[44, 58, 72].map((y) => (
            <path key={y} d={`M18 ${y} q12 -6 24 0 q12 6 24 0 q12 -6 24 0 q8 4 14 0`} fill="none" stroke="#e8ecf2" strokeWidth={3} />
          ))}
          <Word y={114} size={20} fill="#e8ecf2">SIGH</Word>
        </>
      );
    case "sky-birthday":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#9fd4f5" />
          {[[40, 44, RED], [60, 34, YELLOW], [80, 46, BLUE]].map(([x, y, c], i) => (
            <g key={i}>
              <path d={`M${x} ${Number(y) + 12} q-3 10 2 20`} fill="none" stroke={INK} strokeWidth={1.5} />
              <ellipse cx={Number(x)} cy={Number(y)} rx={9} ry={11} fill={String(c)} strokeWidth={2.5} />
            </g>
          ))}
          <Word y={114} size={16} fill={RED}>HAPPY BDAY</Word>
        </>
      );
    case "sky-blossoms":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#f3dcea" />
          <path d="M16 30 Q50 40 78 30 Q92 26 100 36" fill="none" stroke="#4a2e2a" strokeWidth={4} />
          {[[40, 36], [62, 34], [84, 30], [50, 62], [74, 70], [36, 78]].map(([x, y], i) => (
            <g key={i} transform={`translate(${x} ${y})`}>
              {[0, 72, 144, 216, 288].map((r) => (
                <ellipse key={r} cx={0} cy={-4} rx={3} ry={4.5} transform={`rotate(${r})`} fill={i % 2 ? "#ffc2d6" : PINK} strokeWidth={1} />
              ))}
            </g>
          ))}
          <Word y={114} size={18} fill={PINK}>BLOOM</Word>
        </>
      );
    case "sky-lanterns":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#2e1c4a" />
          {[[42, 60, 12], [66, 40, 15], [86, 64, 9], [52, 30, 8]].map(([x, y, w], i) => (
            <rect key={i} x={x! - w! / 2} y={y! - w! * 0.6} width={w} height={w! * 1.25} rx={w! / 4} fill={ORANGE} stroke="#ffd98a" strokeWidth={1.5} />
          ))}
          <Word y={114} size={18} fill="#ffd98a">LIGHT UP</Word>
        </>
      );
    case "sky-onmyway":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#e8946a" />
          <path d="M14 76 L106 76 L104 92 Q60 104 16 92 Z" fill="#3e3a5e" strokeWidth={2} />
          <path d="M78 58 L108 50 L108 70 Z" fill="#fff6c8" opacity={0.75} strokeWidth={0} />
          <path d="M28 72 L32 62 L44 60 L52 52 L70 52 L78 60 L82 62 L82 72 Z" fill={RED} strokeWidth={2.5} />
          <circle cx={40} cy={74} r={5} fill={INK} strokeWidth={1.5} />
          <circle cx={72} cy={74} r={5} fill={INK} strokeWidth={1.5} />
          <Word y={114} size={16} fill="#fff1c0">ON MY WAY</Word>
        </>
      );
    case "sky-balloons":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#ffcf7a" />
          <path d="M60 22 C44 22 36 34 36 46 C36 58 46 64 50 72 L70 72 C74 64 84 58 84 46 C84 34 76 22 60 22 Z" fill={RED} strokeWidth={2.5} />
          <path d="M60 22 C54 22 50 34 50 46 C50 58 54 64 55 72 L65 72 C66 64 70 58 70 46 C70 34 66 22 60 22 Z" fill={YELLOW} strokeWidth={1.5} />
          <rect x={54} y={78} width={12} height={9} rx={1.5} fill="#8a5a2a" strokeWidth={2} />
          <path d="M51 72 L55 78 M69 72 L65 78" strokeWidth={1.5} />
          <Word y={114} size={18} fill="#8a3a2a">UP UP</Word>
        </>
      );
    case "sky-mothman":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#2a2a3c" />
          <path d="M60 46 C50 28 24 26 18 40 C14 50 28 58 40 58 C32 66 36 80 48 80 C56 80 60 68 60 60 C60 68 64 80 72 80 C84 80 88 66 80 58 C92 58 106 50 102 40 C96 26 70 28 60 46 Z" fill="#0a090f" strokeWidth={2} />
          <ellipse cx={55} cy={50} rx={3.5} ry={2} fill={RED} strokeWidth={0} />
          <ellipse cx={65} cy={50} rx={3.5} ry={2} fill={RED} strokeWidth={0} />
          <Word y={114} size={18} fill="#ff6a5a">MOTHMAN</Word>
        </>
      );
    case "sky-jackalope":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#f2c48a" />
          <g transform="translate(18 26) scale(1.05)" fill="#2a1c18" strokeWidth={0}>
            <ellipse cx={36} cy={42} rx={21} ry={12} />
            <circle cx={22} cy={44} r={12} />
            <path d="M48 36 C52 30 54 27 58 25 L64 32 C60 36 56 42 52 46 Z" />
            <ellipse cx={62} cy={29} rx={9} ry={6.5} transform="rotate(-12 62 29)" />
            <ellipse cx={54} cy={13} rx={2.8} ry={12} transform="rotate(-22 54 13)" />
            <path d="M63 24 L66 11 M65 17 L71 14 M66 11 L63 5 M66 11 L71 7" stroke="#2a1c18" strokeWidth={2} fill="none" />
          </g>
          <Word y={114} size={16} fill="#5a3a2a">JACKALOPE</Word>
        </>
      );
    case "sky-thunderbird":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#5a6274" />
          <path d="M60 50 C52 42 36 36 16 42 C26 46 30 50 32 54 C40 50 50 52 56 58 L58 76 L60 72 L62 76 L64 58 C70 52 80 50 88 54 C90 50 94 46 104 42 C84 36 68 42 60 50 Z" fill="#0c0e16" strokeWidth={2} />
          <path d="M80 22 L72 38 L80 38 L70 54" fill="none" stroke={YELLOW} strokeWidth={3} />
          <Word y={114} size={14} fill="#e8ecf2">THUNDERBIRD</Word>
        </>
      );
    case "sky-fishing":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#c8dcea" />
          <path d="M14 62 L106 62 L104 84 Q60 102 16 84 Z" fill="#4a84a8" strokeWidth={2} />
          <path d="M20 22 L56 58" stroke={BROWN} strokeWidth={4} />
          <path d="M20 22 Q50 30 74 60" stroke="#fff" strokeWidth={1.2} fill="none" />
          <circle cx={74} cy={62} r={6} fill="#fff" strokeWidth={2} />
          <path d="M68 62 A6 6 0 0 1 80 62 Z" fill={RED} strokeWidth={0} />
          <path d="M30 52 C38 40 54 40 60 48 L68 42 L66 50 L68 58 L60 52 C54 60 38 62 30 52 Z" fill="#6a9a6a" strokeWidth={2} transform="rotate(-20 48 50)" />
          <Word y={114} size={14} fill={BLUE}>GONE FISHING</Word>
        </>
      );
    case "sky-hug":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#ffd6c8" />
          <circle cx={36} cy={34} r={7} fill="#f6a86a" strokeWidth={2} />
          <circle cx={84} cy={34} r={7} fill="#a89ae8" strokeWidth={2} />
          <ellipse cx={42} cy={62} rx={22} ry={24} fill="#f6a86a" strokeWidth={2.5} />
          <ellipse cx={78} cy={62} rx={22} ry={24} fill="#a89ae8" strokeWidth={2.5} />
          <path d="M54 66 Q66 62 76 54" stroke="#c8743a" strokeWidth={6} fill="none" />
          <path d="M66 66 Q54 62 44 54" stroke="#6a5ab8" strokeWidth={6} fill="none" />
          <path d="M34 54 Q37 51 40 54 M80 54 Q83 51 86 54" stroke={INK} strokeWidth={2} fill="none" />
          <path d={heart(60, 26, 9)} fill={PINK} strokeWidth={1.5} />
          <Word y={114} size={18} fill={RED}>BIG HUG</Word>
        </>
      );
    case "sky-autumn":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#f6c98a" />
          <path transform="translate(34 24) scale(2.2)" d="M12 1 L13.6 6 L17 4.5 L16 9 L21 8.5 L18.5 12 L22 14 L16.5 15 L17 19 L13 16.5 L12.5 23 L11.5 23 L11 16.5 L7 19 L7.5 15 L2 14 L5.5 12 L3 8.5 L8 9 L7 4.5 L10.4 6 Z" fill={ORANGE} strokeWidth={1} />
          <path d="M30 78 C34 70 42 72 42 80 C36 84 32 84 30 78 Z" fill={RED} strokeWidth={2} />
          <path d="M84 30 C92 28 96 34 92 40 C86 40 84 36 84 30 Z" fill={YELLOW} strokeWidth={2} />
          <Word y={114} size={17} fill={ORANGE}>FALL!</Word>
        </>
      );
    case "sky-rocket":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#16204a" />
          <circle cx={88} cy={30} r={10} fill="#e8e2cc" strokeWidth={2} />
          <g transform="rotate(35 60 58)">
            <path d="M52 76 Q60 98 68 76 Z" fill={ORANGE} strokeWidth={2} />
            <path d="M60 22 C70 30 72 44 72 58 L72 76 L48 76 L48 58 C48 44 50 30 60 22 Z" fill={CREAM} strokeWidth={2.5} />
            <path d="M48 64 L40 80 L48 76 Z M72 64 L80 80 L72 76 Z" fill={RED} strokeWidth={2} />
            <circle cx={60} cy={52} r={6} fill={BLUE} strokeWidth={2} />
          </g>
          <Word y={114} size={15} fill={YELLOW}>TO THE MOON</Word>
        </>
      );
    case "sky-newyear":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#1a1648" />
          <path d="M44 34 L52 64 L48 84 M76 34 L68 64 L72 84" fill="none" stroke={CREAM} strokeWidth={3} />
          <path d="M40 30 L58 30 L54 50 C52 58 44 58 42 50 Z M62 30 L80 30 L78 50 C76 58 68 58 66 50 Z" fill={YELLOW} strokeWidth={2.5} />
          <path d={sparkle(60, 20, 8)} fill="#fff" strokeWidth={1.5} />
          <path d={sparkle(30, 66, 4)} fill={PINK} strokeWidth={1} />
          <path d={sparkle(92, 62, 5)} fill={BLUE} strokeWidth={1} />
          <Word y={114} size={13} fill={YELLOW}>HAPPY NEW YEAR</Word>
        </>
      );
    case "sky-trophy":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#3a2a6a" />
          <path d="M40 30 C28 30 28 48 44 52 M80 30 C92 30 92 48 76 52" fill="none" stroke={YELLOW} strokeWidth={5} />
          <path d="M40 24 L80 24 C80 50 72 62 60 64 C48 62 40 50 40 24 Z" fill={YELLOW} strokeWidth={2.5} />
          <path d="M56 64 L64 64 L66 76 L54 76 Z M46 76 L74 76 L76 86 L44 86 Z" fill={YELLOW} strokeWidth={2.5} />
          <path d={sparkle(60, 40, 8)} fill="#fff" strokeWidth={1} />
          <Word y={114} size={16} fill={YELLOW}>YOU DID IT</Word>
        </>
      );
    case "sky-disco":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#2a1048" />
          <path d="M60 8 L60 22" stroke="#ccc" strokeWidth={2} />
          <path d="M50 52 L24 92 M60 54 L60 96 M70 52 L96 92" stroke={PINK} strokeWidth={6} opacity={0.6} />
          <circle cx={60} cy={42} r={20} fill="#c8c8e0" strokeWidth={2.5} />
          <path d="M42 34 H78 M40 42 H80 M42 50 H78 M52 23 V61 M60 22 V62 M68 23 V61" stroke="#8a8aa8" strokeWidth={1.5} />
          <path d={sparkle(52, 34, 4)} fill="#fff" strokeWidth={0} />
          <Word y={114} size={15} fill={PINK}>DANCE PARTY</Word>
        </>
      );
    case "sky-holidays":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#16245a" />
          <path d="M14 36 Q60 64 106 36" fill="none" stroke="#1a3a1a" strokeWidth={2} />
          {[[24, 42, RED], [40, 49, YELLOW], [60, 51, GREEN], [80, 49, BLUE], [96, 42, PINK]].map(([x, y, c], i) => (
            <ellipse key={i} cx={x as number} cy={(y as number) + 5} rx={4} ry={6} fill={c as string} strokeWidth={1.5} />
          ))}
          <path d="M60 64 L72 86 L48 86 Z" fill="#1d6a3a" strokeWidth={2} />
          <path d={sparkle(60, 62, 5)} fill={YELLOW} strokeWidth={1} />
          <Word y={114} size={15} fill="#f4f8ff">HOLIDAYS</Word>
        </>
      );
    case "sky-payday":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#cdebc0" />
          <g transform="rotate(-14 60 50)">
            <rect x={28} y={34} width={64} height={30} rx={3} fill="#7fbf6a" strokeWidth={2.5} />
            <circle cx={60} cy={49} r={10} fill="#a8d898" strokeWidth={1.5} />
            <text x={60} y={55} fontSize={16} fontWeight={900} textAnchor="middle" fill="#2c5a2a" stroke="none">$</text>
          </g>
          <circle cx={36} cy={78} r={8} fill={YELLOW} strokeWidth={2} />
          <circle cx={86} cy={76} r={7} fill={YELLOW} strokeWidth={2} />
          <Word y={114} size={18} fill={GREEN}>PAYDAY</Word>
        </>
      );
    case "sky-roses":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#fbd2de" />
          <path d="M60 92 C56 76 64 64 60 52" stroke="#2f7a3a" strokeWidth={4} fill="none" />
          <path d="M58 76 C46 68 40 74 38 80 C46 82 52 80 58 76 Z" fill={GREEN} strokeWidth={1.5} />
          <circle cx={60} cy={40} r={18} fill={RED} strokeWidth={2.5} />
          <path d="M52 40 C52 30 68 30 68 40 C68 48 56 48 56 40 C56 36 62 36 62 40" stroke="#8a0a20" strokeWidth={2} fill="none" />
          <Word y={114} size={16} fill={RED}>THANK YOU</Word>
        </>
      );
    case "sky-shook":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#d8cdb8" />
          <path d="M14 70 L106 70 L106 90 Q60 104 14 90 Z" fill="#9a7a52" strokeWidth={2} />
          <path d="M20 78 L34 72 L44 82 L58 74 L70 84 L84 74 L100 80" stroke={INK} strokeWidth={2.5} fill="none" />
          <path d="M44 40 L60 26 L76 40 L76 64 L44 64 Z" fill={CREAM} strokeWidth={2.5} transform="rotate(-8 60 64)" />
          <path d="M28 36 L22 30 M30 46 L22 46 M92 36 L98 30 M90 46 L98 46" stroke={INK} strokeWidth={2.5} />
          <Word y={114} size={18} fill={ORANGE}>SHOOK</Word>
        </>
      );
    case "sky-bubbles":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#8fd9e8" />
          {[[48, 50, 18], [76, 36, 11], [78, 70, 8], [34, 76, 7], [62, 24, 6]].map(([x, y, rr], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r={rr} fill="rgba(255,255,255,.35)" stroke="#fff" strokeWidth={2} />
              <circle cx={x! - rr! * 0.35} cy={y! - rr! * 0.35} r={rr! * 0.22} fill="#fff" stroke="none" />
            </g>
          ))}
          <Word y={114} size={18} fill="#fff">BUBBLY</Word>
        </>
      );
    case "sky-coffee":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#f2cf9e" />
          <path d="M46 30 C42 24 50 20 46 14 M60 30 C56 24 64 20 60 14 M74 30 C70 24 78 20 74 14" stroke="#fff" strokeWidth={3} fill="none" />
          <path d="M82 46 C96 46 96 70 80 70" stroke={CREAM} strokeWidth={6} fill="none" />
          <path d="M34 38 L86 38 L82 82 C82 88 38 88 38 82 Z" fill={CREAM} strokeWidth={2.5} />
          <path d="M35 54 L85 54 L84 62 L36 62 Z" fill={RED} strokeWidth={0} />
          <ellipse cx={60} cy={38} rx={26} ry={5} fill="#6a3a1e" strokeWidth={2} />
          <Word y={114} size={15} fill={BROWN}>NEED COFFEE</Word>
        </>
      );
    case "sky-luck":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#c4eba8" />
          {[0, 90, 180, 270].map((a) => (
            <path key={a} transform={`rotate(${a} 60 50)`} d={heart(60, 34, 14)} fill="#3fae4a" strokeWidth={2} />
          ))}
          <path d="M60 50 Q66 66 74 80" stroke="#1e6a2a" strokeWidth={4} fill="none" />
          <path d={sparkle(92, 26, 6)} fill={YELLOW} strokeWidth={1} />
          <Word y={114} size={16} fill={GREEN}>GOOD LUCK</Word>
        </>
      );
    case "sky-lakemonster":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#8a8aa8" />
          <path d="M14 66 L106 66 L104 84 Q60 102 16 84 Z" fill="#3a4260" strokeWidth={2} />
          <path d="M34 68 C34 48 32 34 42 24 C48 18 58 18 62 24 C64 28 60 30 56 30 C50 30 48 34 46 40 C44 50 46 60 48 68 Z" fill="#1c2a2a" strokeWidth={2} />
          <path d="M60 68 C62 56 76 56 78 68 Z M84 68 C86 60 96 60 98 68 Z" fill="#1c2a2a" strokeWidth={2} />
          <circle cx={56} cy={24} r={2} fill={YELLOW} stroke="none" />
          <Word y={114} size={14} fill="#e8ecf2">LAKE MONSTER</Word>
        </>
      );
    case "sky-ghosts":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#1a1f42" />
          <path d="M38 76 C38 40 46 22 60 22 C74 22 82 40 82 76 Q77 70 72 76 Q66 82 60 76 Q54 70 48 76 Q43 82 38 76 Z" fill="#f4f6ff" strokeWidth={2.5} />
          <ellipse cx={52} cy={44} rx={4} ry={6} fill={INK} stroke="none" />
          <ellipse cx={68} cy={44} rx={4} ry={6} fill={INK} stroke="none" />
          <ellipse cx={60} cy={60} rx={5} ry={6} fill={INK} stroke="none" />
          <Word y={114} size={20} fill="#f4f6ff">BOO!</Word>
        </>
      );
    case "sky-campfire":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#121a36" />
          <path d="M60 84 C38 82 38 60 48 48 C50 58 54 58 54 52 C54 40 58 30 64 20 C66 36 80 44 78 64 C82 60 82 54 82 50 C90 64 84 84 60 84 Z" fill={ORANGE} strokeWidth={2.5} />
          <path d="M60 84 C50 82 48 74 52 66 C54 70 58 70 58 66 C58 60 60 54 64 48 C66 58 72 64 70 74 C74 72 74 70 74 68 C76 78 70 84 60 84 Z" fill={YELLOW} strokeWidth={0} />
          <path d="M34 88 L86 80 M34 80 L86 88" stroke={BROWN} strokeWidth={6} />
          <Word y={114} size={18} fill={ORANGE}>COZY</Word>
        </>
      );
    case "sky-beach":
      return (
        <>
          <circle cx={60} cy={54} r={46} fill="#9adcf6" />
          <circle cx={84} cy={28} r={9} fill={YELLOW} strokeWidth={2} />
          <path d="M14 60 Q30 54 46 60 T78 60 T106 60 L106 72 L14 72 Z" fill={BLUE} strokeWidth={2} />
          <path d="M14 72 L106 72 L104 84 Q60 102 16 84 Z" fill="#f4dca4" strokeWidth={2} />
          <path d="M44 84 L48 42" stroke={INK} strokeWidth={2.5} />
          <path d="M28 52 C30 34 66 32 70 50 Z" fill={RED} strokeWidth={2.5} />
          <Word y={114} size={16} fill={BLUE}>BEACH DAY</Word>
        </>
      );
    default:
      return (
        <Word y={66} size={40}>
          {stickerInfo(id)?.emoji ?? "?"}
        </Word>
      );
  }
}

/** One sticker. `play` changes to make it do its move again. */
export function StickerArt({ id, icon = "", color = "", size = 120, play = 0, still = false }: { id: string; icon?: string; color?: string; size?: number; play?: number; still?: boolean }) {
  const cut = useId().replace(/:/g, "");
  const info = stickerInfo(id);
  const me = useMemo(() => (info?.you ? avatarUrl(icon, color) : ""), [color, icon, info?.you]);
  return (
    <svg
      key={play}
      viewBox="-6 -6 132 132"
      width={size}
      height={size}
      role="img"
      aria-label={info?.label ?? "Sticker"}
      className={still || !info ? "block" : `block sticker-play sticker-${info.motion}`}
    >
      <defs>
        {/* A white edge all the way round, and a soft shadow: a die-cut sticker. */}
        <filter id={cut} x="-10%" y="-10%" width="120%" height="120%">
          <feMorphology in="SourceAlpha" operator="dilate" radius={4} result="grown" />
          <feFlood floodColor="#ffffff" />
          <feComposite in2="grown" operator="in" result="edge" />
          <feGaussianBlur in="grown" stdDeviation={1.6} result="blur" />
          <feOffset in="blur" dy={1.5} result="drop" />
          <feFlood floodColor="#000000" floodOpacity={0.28} />
          <feComposite in2="drop" operator="in" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="edge" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter={`url(#${cut})`} stroke={INK} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round">
        {art(id, me)}
      </g>
    </svg>
  );
}

/** A sticker in a chat: tap it to see it move again. */
export function ChatStickerView({ id, icon, color, size = 132 }: { id: string; icon: string; color: string; size?: number }) {
  const [play, setPlay] = useState(0);
  return (
    <button
      type="button"
      onClick={() => {
        setPlay((n) => n + 1);
        // A sky reaction plays across the chat again (friend-chat.tsx listens).
        if (id.startsWith("sky-")) window.dispatchEvent(new CustomEvent("sky-reaction", { detail: id }));
      }}
      aria-label={stickerInfo(id)?.label ?? "Sticker"}
      className="block"
    >
      <StickerArt id={id} icon={icon} color={color} size={size} play={play} />
    </button>
  );
}

/** The sticker drawer: yours (with your avatar), then the road ones. Tap one to send it. */
/** Event stickers earned (hunt-events.ts), as last seen: kept on the phone so the tray opens with them. */
function savedUnlocks(): string[] {
  try {
    return JSON.parse(localStorage.getItem("event-unlocks") ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function StickerTray({ icon, color, onPick, onPickMine }: { icon: string; color: string; onPick: (sticker: StickerInfo) => void; /** One of your own stickers (my-stickers.tsx). */ onPickMine?: (image: string) => void }) {
  const [tab, setTab] = useState<"you" | "road" | "talk" | "wild" | "event" | "sky" | "mine">("you");
  const [unlocked, setUnlocked] = useState<string[]>(savedUnlocks);
  useEffect(() => {
    void import("@/lib/hunt-events-api")
      .then(({ myEventUnlocks }) => myEventUnlocks())
      .then((got) => {
        setUnlocked(got);
        try {
          localStorage.setItem("event-unlocks", JSON.stringify(got));
        } catch {
          /* not kept */
        }
      })
      .catch(() => undefined);
  }, []);
  // Draw a few at a time, so the drawer opens straight away.
  const [shown, setShown] = useState(8);
  useEffect(() => {
    if (shown >= STICKERS.length) return;
    const id = window.setTimeout(() => setShown((n) => n + 8), 40);
    return () => window.clearTimeout(id);
  }, [shown]);
  const list = STICKERS.filter((sticker) => (sticker.you ? "you" : (sticker.set ?? "road")) === tab);
  const earnedIn = (id: string) => {
    const ev = id.replace(/^ev-/, "");
    return ev === "latkes" || ev === "menorah" ? "Hanukkah" : (STICKERS.find((s) => s.id === id)?.label ?? "an event");
  };
  return (
    <div>
      <div className={"grid rounded-xl bg-bg/60 p-1 " + (onPickMine ? "grid-cols-7" : "grid-cols-6")}>
        {(
          [
            ...(onPickMine ? ([["mine", "Mine"]] as const) : []),
            ["you", "With you"],
            ["road", "Road"],
            ["talk", "Say it"],
            ["wild", "Outside"],
            ["sky", "Sky"],
            ["event", "Events"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={"h-9 rounded-lg leading-none " + "text-[12px] " + (tab === key ? "bg-elevated text-ink shadow-sm" : "text-muted")}>
            {label}
          </button>
        ))}
      </div>
      {tab === "mine" && onPickMine ? (
        <div className="mt-3 max-h-[46dvh] overflow-y-auto pb-1">
          <MyStickerGrid onSend={onPickMine} size={70} />
        </div>
      ) : null}
      {tab === "sky" ? <p className="mt-2 px-1 text-xs text-muted">Plays across the chat's background for a few seconds, for everyone in the chat. Tap it later to play it again.</p> : null}
      {tab === "event" ? <p className="mt-2 px-1 text-xs text-muted">Earned in Cryptid Hunt's seasonal events. Yours for good once you have them.</p> : null}
      <div className="mt-3 grid max-h-[46dvh] grid-cols-4 gap-1 overflow-y-auto pb-1">
        {list.map((sticker, index) => {
          const locked = sticker.set === "event" && !unlocked.includes(sticker.id);
          return (
            <button
              key={sticker.id}
              type="button"
              disabled={locked}
              onClick={() => onPick(sticker)}
              aria-label={locked ? `${sticker.label}: earn it in ${earnedIn(sticker.id)}` : `Send ${sticker.label}`}
              className="relative grid aspect-square place-items-center rounded-xl active:bg-elevated disabled:active:bg-transparent"
            >
              {index < shown ? (
                <span className={locked ? "opacity-35 grayscale" : ""}>
                  <StickerArt id={sticker.id} icon={icon} color={color} size={76} still />
                </span>
              ) : null}
              {locked ? <span className="absolute bottom-1 rounded-full bg-surface/90 px-1.5 text-[10px] text-muted">🔒 {earnedIn(sticker.id)}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
