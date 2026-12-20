// The living sky behind a chat (Settings › Chats › Living sky): the real time of day, weather and
// moon where you are. Far apart from a friend who shares their location: their sky on the left,
// yours on the right (your messages' side).
//
// The extras (sky-fx.ts) each show when anyone in the chat has them on: the real sun and moon, a
// horizon, tilt, wildlife, seasons, sky events, a light for each message, the conversation's
// weather, shooting stars, the skies blending when they match, and something on the ridge.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { meteorShower, moonPhase, skyTime, sunHeight, weatherAt, type SkyNow, type SkyTime, type SkyWeather } from "@/lib/sky";
import type { SkyFx } from "@/lib/sky-fx";
import type { Weather as ChatMood } from "@/lib/chat-weather";
import { auroraLikely, CAMEO_MS, cameoNow, fullMoonName, holidayLights, jupiter, landAt, mix, moonSpot, seasonOf, seeded, skyColors, sunSpot, venus, type Land } from "@/lib/sky-scene";

const GRADIENT: Record<SkyTime, string> = {
  night: "linear-gradient(180deg, #0b1330 0%, #1d2650 60%, #2c2f55 100%)",
  dawn: "linear-gradient(180deg, #3d4a7a 0%, #c58fa0 55%, #f2c38f 100%)",
  dusk: "linear-gradient(180deg, #2b3566 0%, #a2628a 50%, #f0955f 100%)",
  golden: "linear-gradient(180deg, #8fb6dd 0%, #f3d59b 75%, #f6b980 100%)",
  day: "linear-gradient(180deg, #7fb2e5 0%, #b9d8f0 65%, #e4eef5 100%)",
};

/** Layers shift with the phone's tilt: far ones (the sky) a little, near ones (the land) more. */
const tilt = (k: number): CSSProperties => ({ transform: `translate3d(calc(var(--sky-tx, 0) * ${k}px), calc(var(--sky-ty, 0) * ${k * 0.6}px), 0)` });

function Moon({ phase, style, size = 36, pale }: { phase: number; style?: CSSProperties; size?: number; pale?: boolean }) {
  // A lit disc with a shadow disc slid across it: waxing lit on the right, waning on the left.
  const lit = phase <= 0.5 ? phase * 2 : (1 - phase) * 2;
  const shift = (1 - lit) * 28 * (phase <= 0.5 ? -1 : 1);
  const full = Math.abs(phase - 0.5) < 0.035;
  const id = useMemo(() => `moon-disc-${Math.round(phase * 1000)}`, [phase]);
  return (
    <svg viewBox="-16 -16 32 32" className="absolute" width={size} height={size} aria-hidden style={{ ...(full && !pale ? { filter: "drop-shadow(0 0 10px rgba(255,245,210,0.85))" } : {}), opacity: pale ? 0.55 : 1, ...style }}>
      <defs>
        <clipPath id={id}>
          <circle r="12" />
        </clipPath>
      </defs>
      <circle r="12" fill="#f4ecd2" />
      <circle r="12" cx={shift} fill={pale ? "#9fb7d6" : "#1b2347"} opacity={lit > 0.98 ? 0 : pale ? 0.6 : 0.92} clipPath={`url(#${id})`} />
    </svg>
  );
}

const stars = Array.from({ length: 46 }, (_, i) => ({ x: (i * 61) % 100, y: (i * 37) % 70, r: i % 5 === 0 ? 1.6 : 1, d: (i % 7) * 0.6 }));

export type HalfState = { time: SkyTime; weather: SkyWeather; moonUp: boolean };

/** One message's light rising up the sky (fireflies at night, lanterns by day). */
type Mote = { id: string; x: number; sway: number; mine: boolean };

export function SkyHalf({
  lat,
  lon,
  label,
  calm,
  fx,
  mood,
  motes,
  side,
  onState,
}: {
  lat: number;
  lon: number;
  label?: string;
  calm: boolean;
  fx: Set<SkyFx>;
  mood?: ChatMood | null;
  motes?: Mote[];
  side?: "left" | "right";
  onState?: (s: HalfState) => void;
}) {
  const [now, setNow] = useState<SkyNow | null>(null);
  const [tick, setTick] = useState(() => Date.now());
  const live = fx.has("sunpath");
  useEffect(() => {
    let dead = false;
    void weatherAt(lat, lon).then((w) => {
      if (!dead) setNow(w);
    });
    // The real sun moves: a minute at a time with the sun on, five without.
    const timer = window.setInterval(() => setTick(Date.now()), live ? 60_000 : 5 * 60_000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [lat, lon, live]);
  const when = new Date(tick);
  const time = skyTime(lat, lon, when);
  const phase = moonPhase(when);
  const shower = meteorShower(when);
  const realWeather = now?.weather ?? "clear";
  // The conversation's weather: a stormy chat darkens the sky; a quiet one clears it.
  const moody = fx.has("mood") && mood ? mood : null;
  const weather: SkyWeather = moody === "storm" && realWeather === "clear" ? "cloudy" : realWeather;
  const clearing = moody === "calm" || moody === "rainbow";
  const dark = time === "night" || time === "dusk" || time === "dawn";
  const h = sunHeight(lat, lon, when);
  const season = seasonOf(when, lat);
  const month = when.getMonth() + 1;
  const leaves = !calm && weather === "clear" && (month === 10 || month === 11) && time !== "night";
  const windy = (now?.wind ?? 0) > 18;
  const sun = live ? sunSpot(lat, lon, when) : null;
  const moon = live ? moonSpot(lon, when) : null;
  const moonUp = live ? !!moon : time === "night" && phase > 0.03 && phase < 0.97;
  const colors = live ? skyColors(h, weather) : null;
  const starry = h < -8 && weather !== "cloudy" && weather !== "fog" && weather !== "storm" && weather !== "rain" && weather !== "snow";
  const land = fx.has("horizon") ? landAt(lat, lon) : null;
  const bottom = colors ? colors[2] : dark ? "#2c2f55" : "#e4eef5";

  useEffect(() => onState?.({ time, weather, moonUp }), [time, weather, moonUp, onState]);

  return (
    <div
      className="relative h-full flex-1 overflow-hidden"
      data-sky={time}
      data-weather={weather}
      data-land={land ?? undefined}
      style={{ background: colors ? `linear-gradient(180deg, ${colors[0]} 0%, ${colors[1]} 58%, ${colors[2]} 100%)` : GRADIENT[time] }}
    >
      {/* Stars, the moon, meteors. */}
      <div className="absolute inset-[-12px]" style={tilt(5)}>
        {(live ? starry : time === "night" && weather !== "cloudy" && weather !== "fog" && weather !== "storm") ? (
          <>
            {stars.map((s, i) => (
              <span key={i} className={"absolute rounded-full bg-white " + (calm ? "" : "sky-twinkle")} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.r * 2, height: s.r * 2, animationDelay: `${s.d}s`, opacity: live ? Math.min(0.85, (-h - 6) / 10) : 0.8 }} />
            ))}
            {shower && !calm ? [0, 1, 2].map((i) => <span key={i} className="sky-meteor absolute h-px w-24" style={{ top: `${8 + i * 14}%`, left: `${20 + i * 25}%`, animationDelay: `${i * 2.3}s` }} />) : null}
          </>
        ) : null}
        {/* The moon: where it really is with the sun and moon on; otherwise high at night. */}
        {live ? (
          moon && phase > 0.03 && phase < 0.97 && (weather === "clear" || weather === "cloudy") ? (
            <>
              <Moon phase={phase} pale={h > -2} style={{ left: `${moon.x}%`, top: `${moon.y}%`, transform: "translate(-50%, -50%)" }} />
              {fx.has("events") && fullMoonName(when) && h < -2 ? (
                <span className="absolute text-[10px] font-semibold tracking-wide whitespace-nowrap text-white/80" style={{ left: `${moon.x}%`, top: `calc(${moon.y}% + 24px)`, transform: "translateX(-50%)" }}>
                  {fullMoonName(when)}
                </span>
              ) : null}
            </>
          ) : null
        ) : time === "night" && weather !== "cloudy" && weather !== "fog" && weather !== "storm" && phase > 0.03 && phase < 0.97 ? (
          <Moon phase={phase} style={{ top: "9%", right: "14%" }} />
        ) : null}
        {/* The sun. */}
        {sun && (weather === "clear" || weather === "cloudy") ? (
          <span
            className="absolute rounded-full"
            style={{
              left: `${sun.x}%`,
              top: `${sun.y}%`,
              width: 46,
              height: 46,
              transform: "translate(-50%, -50%)",
              background: sun.h < 6 ? "radial-gradient(circle, #ffe2a8 0%, #ffb874 55%, rgba(255,160,90,0) 72%)" : "radial-gradient(circle, #fffbe6 0%, #fff1c2 50%, rgba(255,240,190,0) 72%)",
              boxShadow: sun.h < 6 ? "0 0 70px 30px rgba(255,170,100,0.35)" : "0 0 80px 40px rgba(255,244,200,0.45)",
              opacity: weather === "cloudy" ? 0.5 : 1,
            }}
          />
        ) : !live && (time === "day" || time === "golden") && weather === "clear" ? (
          <span className="absolute -top-16 -right-16 size-56 rounded-full" style={{ background: "radial-gradient(circle, rgba(255,244,200,0.95) 0%, rgba(255,230,160,0.35) 35%, transparent 70%)" }} />
        ) : null}
        {fx.has("events") ? <Events lat={lat} lon={lon} when={when} h={h} calm={calm} clear={weather === "clear"} /> : null}
      </div>

      {/* Weather. */}
      <div className="absolute inset-[-14px]" style={tilt(9)}>
        {weather === "cloudy" || weather === "rain" || weather === "storm" || weather === "snow" ? (
          <>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={"absolute rounded-full blur-2xl " + (calm ? "" : windy ? "sky-drift-fast" : "sky-drift")}
                style={{ top: `${i * 16 - 6}%`, left: `${(i * 37) % 80 - 20}%`, width: "70%", height: 90, background: dark || weather !== "cloudy" ? "rgba(120,128,150,0.55)" : "rgba(255,255,255,0.7)", animationDelay: `${-i * 9}s`, opacity: clearing ? 0.4 : 1 }}
              />
            ))}
          </>
        ) : null}
        {/* A stormy chat: heavy dark clouds rolling in, and now and then a far-off flash. */}
        {moody === "storm" || moody === "heat" ? (
          <>
            {[0, 1, 2].map((i) => (
              <span key={`m${i}`} className={"absolute rounded-full blur-2xl " + (calm ? "" : "sky-drift")} style={{ top: `${i * 12 - 8}%`, left: `${(i * 41) % 70 - 15}%`, width: "80%", height: 110, background: moody === "storm" ? "rgba(48,46,70,0.65)" : "rgba(170,90,60,0.35)", animationDelay: `${-i * 7}s` }} />
            ))}
            {moody === "storm" && !calm ? <span className="sky-flash absolute inset-0 bg-white" /> : null}
          </>
        ) : null}
        {moody === "rainbow" && !dark ? <Rainbow /> : null}
        {weather === "fog" ? <span className={"absolute inset-x-[-20%] top-1/4 h-1/2 bg-white/60 blur-3xl " + (calm ? "" : "sky-drift")} /> : null}
        {(weather === "rain" || weather === "storm") && !calm ? <span className={"sky-rain absolute inset-0 " + (windy ? "sky-rain-wind" : "")} /> : null}
        {weather === "storm" && !calm ? <span className="sky-lightning absolute inset-0 bg-white" /> : null}
        {weather === "snow" && !calm
          ? Array.from({ length: 34 }, (_, i) => <span key={i} className="sky-flake absolute rounded-full bg-white" style={{ left: `${(i * 29) % 100}%`, width: 3 + (i % 3), height: 3 + (i % 3), animationDelay: `${-(i * 0.47) % 8}s`, animationDuration: `${7 + (i % 5)}s` }} />)
          : null}
      </div>

      {fx.has("wildlife") && !calm ? <Wildlife time={time} h={h} season={season} weather={weather} morning={when.getHours() < 12} /> : null}
      {fx.has("seasons") ? <Seasons season={season} time={time} weather={weather} calm={calm} h={h} /> : leaves ? <Leaves /> : null}

      {/* The land. */}
      {land ? <Horizon land={land} sky={bottom} night={h < -6} dusk={h < 2} lights={fx.has("seasons") && holidayLights(when)} calm={calm} seed={`${Math.round(lat)}|${Math.round(lon)}`} /> : null}
      {land ? <span aria-hidden className="absolute inset-x-0 bottom-0 h-[36px]" style={{ background: mix(bottom, h < -6 ? "#0a0d1c" : h < 2 ? "#2a2436" : "#33463c", h < -6 ? 0.85 : 0.72) }} /> : null}
      {weather === "snow" ? <span className="absolute inset-x-0 bottom-0 h-5 rounded-t-[60%] bg-white/90" /> : null}

      {/* A light for each message. */}
      {motes?.length ? <Motes motes={motes} night={h < -3} side={side} /> : null}

      {label ? <span className="absolute top-1.5 left-1/2 -translate-x-1/2 rounded-full bg-black/25 px-2 py-0.5 text-[10px] text-white/90">{label}</span> : null}
    </div>
  );
}

/** Venus, Jupiter, a satellite, the northern lights. */
function Events({ lat, lon, when, h, calm, clear }: { lat: number; lon: number; when: Date; h: number; calm: boolean; clear: boolean }) {
  const [kp, setKp] = useState<number | null>(null);
  const north = lat >= 44;
  useEffect(() => {
    if (!north) return;
    let dead = false;
    void planetaryK().then((k) => !dead && setKp(k));
    return () => {
      dead = true;
    };
  }, [north]);
  if (!clear) return null;
  const v = venus(when);
  const evening = when.getHours() >= 12;
  const showVenus = v && h < 0 && h > -16 && ((v.when === "evening" && evening) || (v.when === "morning" && !evening));
  const j = h < -6 ? jupiter(lon, when) : null;
  return (
    <>
      {kp !== null && h < -10 && auroraLikely(lat, kp) ? (
        <span className={"absolute inset-x-[-10%] top-[4%] h-[42%] blur-xl " + (calm ? "" : "sky-aurora")} style={{ background: "linear-gradient(180deg, rgba(120,90,200,0) 0%, rgba(140,110,220,0.35) 30%, rgba(80,230,160,0.5) 65%, rgba(80,230,160,0) 100%)", maskImage: "linear-gradient(90deg, transparent, black 15%, black 85%, transparent)" }} />
      ) : null}
      {showVenus ? (
        <Planet name="Venus" x={v!.when === "evening" ? 14 : 86} y={70 - v!.high * 26} size={5} />
      ) : null}
      {j ? <Planet name="Jupiter" x={j.x} y={j.y} size={3.5} /> : null}
      {/* A satellite catching the sun, in the first hours of dark (and before dawn). */}
      {!calm && h < -6 && h > -24 ? <span className="sky-cross absolute top-[18%] size-[3px] rounded-full bg-white/90" style={{ animationDuration: "70s", animationDelay: "-12s" }} /> : null}
    </>
  );
}

function Planet({ name, x, y, size }: { name: string; x: number; y: number; size: number }) {
  return (
    <span className="absolute" style={{ left: `${x}%`, top: `${y}%`, transform: "translate(-50%, -50%)" }}>
      <span className="block rounded-full bg-[#fffbe8]" style={{ width: size, height: size, boxShadow: `0 0 ${size * 2}px ${size * 0.8}px rgba(255,250,225,0.7)` }} />
      <span className="absolute top-2 left-1/2 -translate-x-1/2 text-[9px] whitespace-nowrap text-white/60">{name}</span>
    </span>
  );
}

let kpAsk: Promise<number | null> | null = null;
/** Today's planetary K index from NOAA (kept half an hour). */
function planetaryK(): Promise<number | null> {
  try {
    const kept = JSON.parse(localStorage.getItem("atlas-kp") || "null") as { kp: number; t: number } | null;
    if (kept && Date.now() - kept.t < 30 * 60_000) return Promise.resolve(kept.kp);
  } catch {
    // Nothing kept.
  }
  kpAsk ??= fetch("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((rows: unknown) => {
      const last = Array.isArray(rows) ? (rows[rows.length - 1] as unknown) : null;
      const kp = Array.isArray(last) ? Number(last[1]) : Number((last as { Kp?: number } | null)?.Kp);
      if (!Number.isFinite(kp)) return null;
      try {
        localStorage.setItem("atlas-kp", JSON.stringify({ kp, t: Date.now() }));
      } catch {
        // Full.
      }
      return kp;
    })
    .catch(() => null)
    .finally(() => {
      kpAsk = null;
    });
  return kpAsk;
}

function Rainbow() {
  return (
    <span
      className="absolute left-1/2 top-[34%] size-[150%] -translate-x-1/2 rounded-full"
      style={{ background: "radial-gradient(circle, transparent 54%, rgba(255,80,80,.22) 55%, rgba(255,170,60,.22) 56.5%, rgba(255,240,90,.22) 58%, rgba(90,210,110,.22) 59.5%, rgba(80,150,255,.22) 61%, rgba(150,90,230,.2) 62.5%, transparent 64%)" }}
    />
  );
}

/** A bird: a small ink "v" that flaps. */
function Bird({ size = 12, color = "#2a2a35" }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 20 10" width={size} height={size / 2} aria-hidden className="sky-flap">
      <path d="M1 2 Q5 6 10 7 Q15 6 19 2" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Wildlife({ time, h, season, weather, morning }: { time: SkyTime; h: number; season: string; weather: SkyWeather; morning: boolean }) {
  const wet = weather === "rain" || weather === "storm" || weather === "snow";
  if (wet) return null;
  const dawn = morning && h > -6 && h < 14;
  const dusk = !morning && h > -10 && h < 3;
  const geese = (season === "spring" || season === "fall") && h > 0;
  const fireflies = season === "summer" && h < -4 && h > -20;
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {dawn ? (
        <div className="sky-cross absolute top-[22%] flex gap-2" style={{ animationDuration: "26s" }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} style={{ transform: `translateY(${[0, -6, 3, -3, 6][i]}px)` }}>
              <Bird size={10 + (i % 2) * 3} />
            </span>
          ))}
        </div>
      ) : null}
      {dusk ? (
        <div className="absolute top-[30%] left-[18%] flex gap-8">
          {[0, 1, 2].map((i) => (
            <span key={i} className="sky-bat" style={{ animationDelay: `${-i * 0.4}s`, animationDuration: `${1.1 + i * 0.25}s` }}>
              <svg viewBox="0 0 24 10" width={16} height={7} aria-hidden className="sky-flap" style={{ animationDuration: "0.22s" }}>
                <path d="M12 6 L8 2 L5 5 L1 3 L4 8 L12 7 L20 8 L23 3 L19 5 L16 2 Z" fill="#14141c" />
              </svg>
            </span>
          ))}
        </div>
      ) : null}
      {geese && !dawn ? (
        <div className="sky-cross-back absolute top-[14%]" style={{ animationDuration: "48s", animationDelay: "-10s" }}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const k = i - 3;
            return (
              <span key={i} className="absolute" style={{ left: Math.abs(k) * 11, top: k * 6 }}>
                <Bird size={13} color="#323240" />
              </span>
            );
          })}
        </div>
      ) : null}
      {fireflies
        ? Array.from({ length: 14 }, (_, i) => (
            <span key={i} className="absolute" style={{ left: `${(i * 37 + 7) % 96}%`, bottom: `${8 + ((i * 13) % 22)}%` }}>
              <span className="sky-wander block" style={{ animationDelay: `${-i * 0.7}s` }}>
                <span className="sky-blink block size-[4px] rounded-full bg-[#e8ff8a]" style={{ boxShadow: "0 0 8px 3px rgba(220,255,120,0.6)", animationDelay: `${-i * 0.55}s` }} />
              </span>
            </span>
          ))
        : null}
    </div>
  );
}

/** Drawn leaves falling (fall), blossoms (spring), heat over the land (summer). */
function Seasons({ season, time, weather, calm, h }: { season: string; time: SkyTime; weather: SkyWeather; calm: boolean; h: number }) {
  if (calm || weather !== "clear") return null;
  if (season === "fall" && time !== "night") return <Leaves />;
  if (season === "spring" && h > 0)
    return (
      <>
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="sky-leaf absolute" style={{ left: `${(i * 23 + 4) % 100}%`, animationDelay: `${-i * 1.7}s`, animationDuration: `${12 + (i % 4)}s` }}>
            <span className="block h-[6px] w-[9px] rounded-[60%_40%_60%_40%]" style={{ background: i % 3 ? "#f6c6d4" : "#fde4ea", boxShadow: "inset -1px -1px 0 rgba(220,130,160,.4)" }} />
          </span>
        ))}
      </>
    );
  if (season === "summer" && h > 25) return <span className="sky-shimmer absolute inset-x-0 bottom-[14%] h-[10%]" style={{ background: "linear-gradient(0deg, rgba(255,240,210,0.55), rgba(255,240,210,0))", filter: "blur(3px)" }} />;
  return null;
}

const LEAF = ["#c8642a", "#a8461f", "#d99a2b", "#8c4a24"];
function Leaves() {
  return (
    <>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="sky-leaf absolute" style={{ left: `${(i * 23 + 5) % 100}%`, animationDelay: `${-i * 2.6}s` }}>
          <svg viewBox="0 0 20 20" width={13} height={13} aria-hidden>
            <path d="M10 1 C15 5 18 10 10 19 C2 10 5 5 10 1 Z" fill={LEAF[i % 4]} />
            <path d="M10 3 L10 18" stroke="rgba(60,30,10,.5)" strokeWidth="1" />
          </svg>
        </span>
      ))}
    </>
  );
}

/** The land on the horizon, two layers of hills (or mountains, mesas, sea…), with lit windows after dark. */
function Horizon({ land, sky, night, dusk, lights, calm, seed }: { land: Land; sky: string; night: boolean; dusk: boolean; lights: boolean; calm: boolean; seed: string }) {
  const ink = night ? "#0a0d1c" : dusk ? "#2a2436" : "#33463c";
  const far = mix(sky, ink, night ? 0.55 : 0.4);
  const near = mix(sky, ink, night ? 0.85 : 0.72);
  const r = (i: number) => seeded(`${seed}|${i}`);
  const W = 400;
  const ridge = (base: number, amp: number, n: number, k: number, sharp = false) => {
    const pts: string[] = [`M0 ${base}`];
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * W;
      const y = base - amp * (0.35 + r(k + i) * 0.65);
      pts.push(sharp ? `L${x.toFixed(1)} ${y.toFixed(1)}` : `Q${(x - W / n / 2).toFixed(1)} ${(y - amp * 0.3).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(" ") + ` L${W} 100 L0 100 Z`;
  };
  const windows = night || dusk;
  const glow = night ? "#ffd27a" : "#f6c46a";
  let farPath = ridge(70, 18, 6, 0);
  let nearPath = ridge(86, 12, 8, 20);
  const extras: ReactNode[] = [];
  const lit: [number, number][] = [];
  if (land === "mountains") {
    farPath = ridge(66, 44, 7, 40, true);
    nearPath = ridge(86, 22, 9, 60, true);
    // Snow on the far peaks.
    extras.push(<path key="snow" d={ridge(66, 44, 7, 40, true).split(" L400 100")[0]} fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="1.2" strokeLinejoin="round" />);
    lit.push([120, 82], [300, 84]);
  } else if (land === "desert") {
    farPath = "M0 70 L40 70 L48 52 L96 52 L104 70 L220 70 L226 58 L262 58 L270 70 L400 70 L400 100 L0 100 Z";
    nearPath = ridge(90, 6, 6, 80);
    extras.push(
      <g key="cactus" fill={near}>
        <rect x="318" y="64" width="6" height="26" rx="3" />
        <rect x="310" y="72" width="5" height="10" rx="2.5" />
        <rect x="327" y="68" width="5" height="10" rx="2.5" />
      </g>,
    );
    lit.push([150, 86]);
  } else if (land === "coast" || land === "gulf") {
    farPath = land === "coast" ? "M0 74 Q40 58 90 62 Q120 70 150 76 L400 76 L400 100 L0 100 Z" : "M0 80 L400 80 L400 100 L0 100 Z";
    nearPath = "M0 86 L400 86 L400 100 L0 100 Z";
    extras.push(<rect key="sea" x="0" y="76" width="400" height="12" fill={mix(sky, "#2b4a6a", night ? 0.6 : 0.35)} />);
    extras.push(<path key="glint" d="M200 80 L260 80 M230 83 L300 83" stroke="rgba(255,255,255,.35)" strokeWidth="1" />);
    if (land === "coast") {
      extras.push(
        <g key="lighthouse" fill={near}>
          <path d="M56 62 L62 62 L64 82 L54 82 Z" />
          <rect x="55" y="58" width="8" height="5" />
        </g>,
      );
      if (windows) extras.push(<circle key="beam" cx="59" cy="60" r="3" fill={glow} className={calm ? "" : "sky-twinkle"} />);
    } else {
      extras.push(
        <g key="palms" stroke={near} strokeWidth="2" fill="none" strokeLinecap="round">
          <path d="M330 86 Q334 74 332 62 M332 62 Q322 58 316 64 M332 62 Q342 56 348 62 M332 62 Q330 54 324 52 M332 62 Q338 54 344 54" />
          <path d="M360 86 Q362 78 361 70 M361 70 Q354 66 350 70 M361 70 Q368 66 372 70" />
        </g>,
      );
    }
  } else if (land === "plains") {
    farPath = ridge(76, 5, 5, 90);
    nearPath = ridge(88, 3, 6, 100);
    extras.push(
      <g key="farm" fill={near}>
        <rect x="70" y="58" width="10" height="28" />
        <path d="M68 58 L75 50 L82 58 Z" />
        <rect x="84" y="70" width="18" height="16" />
        <path d="M82 70 L93 62 L104 70 Z" />
        <rect x="300" y="62" width="2" height="24" />
        <path d="M301 62 L309 58 M301 62 L297 54 M301 62 L293 66 M301 62 L305 70" stroke={near} strokeWidth="1.5" />
      </g>,
    );
    lit.push([90, 76]);
  } else if (land === "town") {
    const houses = [30, 64, 96, 150, 196, 240, 280, 330, 368];
    extras.push(
      <g key="town" fill={near}>
        {houses.map((x, i) => {
          const w = 18 + (i % 3) * 6;
          const top = 70 - (i % 4) * 4;
          return <path key={x} d={`M${x} 90 L${x} ${top} L${x + w / 2} ${top - 8} L${x + w} ${top} L${x + w} 90 Z`} />;
        })}
        <path d="M210 90 L210 58 L216 44 L222 58 L222 90 Z" />
      </g>,
    );
    houses.forEach((x, i) => lit.push([x + 6, 76 - (i % 4) * 4]));
  } else {
    // Wooded hills: rounded tree tops on the near hill, a farmhouse or two.
    extras.push(
      <g key="trees" fill={near}>
        {Array.from({ length: 16 }, (_, i) => (
          <circle key={i} cx={10 + i * 25 + r(200 + i) * 10} cy={80 - r(220 + i) * 6} r={7 + r(240 + i) * 4} />
        ))}
        <rect x="246" y="72" width="16" height="12" />
        <path d="M244 72 L254 64 L264 72 Z" />
      </g>,
    );
    lit.push([250, 76]);
  }
  return (
    <div className="pointer-events-none absolute inset-x-[-18px] bottom-[34px] h-[26%]" style={tilt(16)} aria-hidden>
      <svg viewBox="0 0 400 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <path d={farPath} fill={far} />
        <path d={nearPath} fill={near} />
        {extras}
        {windows
          ? lit.map(([x, y], i) => (
              <rect key={i} x={x} y={y} width="3" height="3" fill={glow} className={calm || i % 3 ? "" : "sky-twinkle"} style={{ animationDelay: `${i * 0.9}s` }} />
            ))
          : null}
        {lights
          ? Array.from({ length: 22 }, (_, i) => {
              const x = 8 + i * 18;
              const y = 86 + Math.sin(i * 1.7) * 2;
              return <circle key={`b${i}`} cx={x} cy={y} r="1.8" fill={["#ff5a4a", "#ffd34a", "#4ad27a", "#5aa8ff"][i % 4]} className={calm ? "" : "sky-twinkle"} style={{ animationDelay: `${(i % 5) * 0.7}s` }} />;
            })
          : null}
        {lights ? <path d={`M0 86 ${Array.from({ length: 23 }, (_, i) => `L${8 + i * 18} ${86 + Math.sin(i * 1.7) * 2}`).join(" ")}`} fill="none" stroke="rgba(30,30,30,.5)" strokeWidth=".6" /> : null}
      </svg>
    </div>
  );
}

/** A light for each message, rising: theirs on the left, yours on the right. */
function Motes({ motes, night, side }: { motes: Mote[]; night: boolean; side?: "left" | "right" }) {
  const shown = side ? motes.filter((m) => (side === "right" ? m.mine : !m.mine)) : motes;
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {shown.map((m) => (
        <span key={m.id} className="sky-rise absolute bottom-[12%]" style={{ left: `${m.x}%`, ["--sway" as string]: `${m.sway}px` } as CSSProperties}>
          {night ? (
            <span className="block size-[6px] rounded-full bg-[#f4ff9a]" style={{ boxShadow: "0 0 12px 5px rgba(230,255,140,0.55)" }} />
          ) : (
            <span className="block h-[11px] w-[8px] rounded-[45%]" style={{ background: "radial-gradient(circle at 50% 40%, #fff3c4, #f29b4a)", boxShadow: "0 0 10px 3px rgba(255,190,110,0.45)" }} />
          )}
        </span>
      ))}
    </div>
  );
}

// --- Shooting stars and the ridge (shared with the chat, which listens for the double-tap).

/** Where the thing on the ridge is right now (fractions of the sky's box), for a double-tap to find. */
let ridgeBox: { x0: number; x1: number; y0: number; y1: number; until: number } | null = null;
export function ridgeHit(x: number, y: number) {
  return !!ridgeBox && Date.now() < ridgeBox.until && x >= ridgeBox.x0 && x <= ridgeBox.x1 && y >= ridgeBox.y0 && y <= ridgeBox.y1;
}

/** Sightings from the chat's sky, kept on this phone. */
export function logRidgeSighting() {
  try {
    const all = JSON.parse(localStorage.getItem("sky-sightings") || "[]") as number[];
    all.unshift(Date.now());
    localStorage.setItem("sky-sightings", JSON.stringify(all.slice(0, 200)));
    return all.length;
  } catch {
    return 1;
  }
}

function Ridge({ seed, dark, calm }: { seed: string; dark: boolean; calm: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 4000);
    return () => window.clearInterval(t);
  }, []);
  const c = dark ? cameoNow(seed, now) : null;
  useEffect(() => {
    if (!c) {
      ridgeBox = null;
      return;
    }
    const until = c.start + CAMEO_MS;
    ridgeBox = c.kind === "eyes" ? { x0: (c.x - 6) / 100, x1: (c.x + 8) / 100, y0: 0.8, y1: 0.96, until } : { x0: (c.x - 4) / 100, x1: (c.x + 32) / 100, y0: 0.78, y1: 0.96, until };
    return () => {
      ridgeBox = null;
    };
  }, [c?.start, c?.kind, c?.x]);
  if (!c) return null;
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden data-testid="sky-ridge" data-kind={c.kind}>
      {c.kind === "eyes" ? (
        <span className="absolute flex gap-[5px]" style={{ left: `${c.x}%`, bottom: "calc(34px + 4%)" }}>
          {[0, 1].map((i) => (
            <span key={i} className={"block size-[4px] rounded-full bg-[#ff4a3a] " + (calm ? "" : "sky-blink")} style={{ boxShadow: "0 0 6px 2px rgba(255,70,50,.7)", animationDuration: "4s" }} />
          ))}
        </span>
      ) : (
        <span className={"absolute " + (calm ? "" : "sky-walk")} style={{ left: `${c.x}%`, bottom: "calc(34px + 6.5%)", ["--walk" as string]: "28vw", filter: "drop-shadow(0 0 1.5px rgba(210,220,255,.75))" } as CSSProperties}>
          <svg viewBox="0 0 20 40" width={18} height={36}>
            <path d="M10 2 C13 2 14 5 13 8 C16 9 17 13 17 18 L16 26 L14 26 L14 38 L11 38 L10 28 L9 38 L6 38 L6 26 L4 26 L3 18 C3 13 4 9 7 8 C6 5 7 2 10 2 Z" fill="#0b0d14" />
          </svg>
        </span>
      )}
    </div>
  );
}

export type SkyStarShot = { key: string; x: number };

export function ChatSky({
  me,
  them,
  fx,
  mood,
  beats,
  meId,
  shots,
  seed,
}: {
  me: { lat: number; lon: number };
  them?: { lat: number; lon: number; name: string } | null;
  fx?: Set<SkyFx>;
  mood?: ChatMood | null;
  beats?: { at: number; from: string }[];
  meId?: string;
  shots?: SkyStarShot[];
  seed?: string;
}) {
  const calm = useMemo(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches, []);
  const on = useMemo(() => fx ?? new Set<SkyFx>(), [fx]);
  const root = useRef<HTMLDivElement>(null);

  // Tilt: the phone's lean moves the layers a little.
  const tiltOn = on.has("tilt") && !calm;
  useEffect(() => {
    if (!tiltOn) return;
    let raf = 0;
    let gx = 0;
    let gy = 0;
    const onTilt = (e: DeviceOrientationEvent) => {
      gx = Math.max(-1, Math.min(1, (e.gamma ?? 0) / 30));
      gy = Math.max(-1, Math.min(1, ((e.beta ?? 45) - 45) / 30));
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          root.current?.style.setProperty("--sky-tx", gx.toFixed(3));
          root.current?.style.setProperty("--sky-ty", gy.toFixed(3));
        });
    };
    window.addEventListener("deviceorientation", onTilt);
    return () => {
      window.removeEventListener("deviceorientation", onTilt);
      cancelAnimationFrame(raf);
    };
  }, [tiltOn]);

  // A light for each new message (and the last few from the past two minutes).
  const [motes, setMotes] = useState<Mote[]>([]);
  const seenAt = useRef<number>(0);
  useEffect(() => {
    if (!on.has("fireflies") || calm || !beats?.length) return;
    const since = seenAt.current || Date.now() - 120_000;
    const fresh = beats.filter((b) => b.at > since).slice(-10);
    seenAt.current = Math.max(seenAt.current, ...beats.map((b) => b.at));
    if (!fresh.length) return;
    const add = fresh.map((b) => {
      const mine = b.from === meId;
      const r = seeded(`${b.at}|${b.from}`);
      return { id: `${b.at}|${b.from}`, x: mine ? 58 + r * 36 : 6 + r * 36, sway: Math.round((r - 0.5) * 60), mine };
    });
    setMotes((cur) => [...cur, ...add].slice(-24));
    const t = window.setTimeout(() => setMotes((cur) => cur.filter((m) => !add.includes(m))), 11_000);
    return () => window.clearTimeout(t);
  }, [beats, on, calm, meId]);

  // The skies blend when they match: the same rain, or both under the moon.
  const [left, setLeft] = useState<HalfState | null>(null);
  const [right, setRight] = useState<HalfState | null>(null);
  const shared = them && on.has("together") && left && right ? sameSky(left, right) : null;

  const dark = right ? right.time !== "day" && right.time !== "golden" : false;
  return (
    <div ref={root} aria-hidden className="chat-sky pointer-events-none absolute inset-0 -z-10 flex" data-testid="chat-sky" data-fx={[...on].sort().join(" ")} data-vivid={on.has("sunpath") ? "" : undefined}>
      {them ? <SkyHalf lat={them.lat} lon={them.lon} label={`${them.name}'s sky`} calm={calm} fx={on} mood={mood} motes={motes} side="left" onState={setLeft} /> : null}
      {them ? (
        shared ? (
          <span className="relative z-[1] -mx-6 w-12" style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,.12), transparent)" }} />
        ) : (
          <span className="w-px bg-white/40" />
        )
      ) : null}
      <SkyHalf lat={me.lat} lon={me.lon} label={them ? "Your sky" : undefined} calm={calm} fx={on} mood={mood} motes={motes} side={them ? "right" : undefined} onState={setRight} />
      {shared ? (
        <span className="absolute top-8 left-1/2 -translate-x-1/2 rounded-full bg-black/30 px-2.5 py-1 text-[11px] whitespace-nowrap text-white/90" data-testid="sky-together">
          {shared}
        </span>
      ) : null}
      {on.has("cameo") && seed ? <Ridge seed={seed} dark={dark} calm={calm} /> : null}
      {shots?.length && !calm
        ? shots.map((s) => <span key={s.key} className="sky-shoot absolute h-[2px] w-[34vw] rounded-full" style={{ left: `${Math.max(30, s.x * 100)}%`, top: "12%" }} data-testid="sky-shooting-star" />)
        : null}
    </div>
  );
}

function sameSky(a: HalfState, b: HalfState): string | null {
  if (a.weather === b.weather && (a.weather === "rain" || a.weather === "storm")) return "Rain for you both";
  if (a.weather === b.weather && a.weather === "snow") return "Snow for you both";
  if (a.moonUp && b.moonUp) return "The same moon";
  if (a.time === b.time && a.time !== "day") return a.time === "night" ? "Night for you both" : a.time === "dusk" ? "Sunset for you both" : "The same light";
  return null;
}
