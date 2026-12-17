// The living sky behind a chat (Settings › Chats › Living sky): the real time of day, weather and
// moon where you are. Far apart from a friend who shares their location: their sky on the left,
// yours on the right (your messages' side).
import { useEffect, useMemo, useState } from "react";
import { meteorShower, moonPhase, skyTime, weatherAt, type SkyNow, type SkyTime } from "@/lib/sky";

const GRADIENT: Record<SkyTime, string> = {
  night: "linear-gradient(180deg, #0b1330 0%, #1d2650 60%, #2c2f55 100%)",
  dawn: "linear-gradient(180deg, #3d4a7a 0%, #c58fa0 55%, #f2c38f 100%)",
  dusk: "linear-gradient(180deg, #2b3566 0%, #a2628a 50%, #f0955f 100%)",
  golden: "linear-gradient(180deg, #8fb6dd 0%, #f3d59b 75%, #f6b980 100%)",
  day: "linear-gradient(180deg, #7fb2e5 0%, #b9d8f0 65%, #e4eef5 100%)",
};

function Moon({ phase }: { phase: number }) {
  // A lit disc with a shadow disc slid across it: waxing lit on the right, waning on the left.
  const lit = phase <= 0.5 ? phase * 2 : (1 - phase) * 2;
  const shift = (1 - lit) * 28 * (phase <= 0.5 ? -1 : 1);
  const full = Math.abs(phase - 0.5) < 0.035;
  return (
    <svg viewBox="-16 -16 32 32" className="absolute top-[9%] right-[14%] size-9" aria-hidden style={full ? { filter: "drop-shadow(0 0 10px rgba(255,245,210,0.85))" } : undefined}>
      <defs>
        <clipPath id="moon-disc">
          <circle r="12" />
        </clipPath>
      </defs>
      <circle r="12" fill="#f4ecd2" />
      <circle r="12" cx={shift} fill="#1b2347" opacity={lit > 0.98 ? 0 : 0.92} clipPath="url(#moon-disc)" />
    </svg>
  );
}

const stars = Array.from({ length: 46 }, (_, i) => ({ x: (i * 61) % 100, y: (i * 37) % 70, r: i % 5 === 0 ? 1.6 : 1, d: (i % 7) * 0.6 }));

export function SkyHalf({ lat, lon, label, calm }: { lat: number; lon: number; label?: string; calm: boolean }) {
  const [now, setNow] = useState<SkyNow | null>(null);
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    let dead = false;
    void weatherAt(lat, lon).then((w) => {
      if (!dead) setNow(w);
    });
    const timer = window.setInterval(() => setTick(Date.now()), 5 * 60_000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [lat, lon]);
  const when = new Date(tick);
  const time = skyTime(lat, lon, when);
  const phase = moonPhase(when);
  const shower = meteorShower(when);
  const weather = now?.weather ?? "clear";
  const dark = time === "night" || time === "dusk" || time === "dawn";
  const month = when.getMonth() + 1;
  const leaves = !calm && weather === "clear" && (month === 10 || month === 11) && time !== "night";
  const windy = (now?.wind ?? 0) > 18;
  return (
    <div className="relative h-full flex-1 overflow-hidden" data-sky={time} data-weather={weather} style={{ background: GRADIENT[time] }}>
      {time === "night" && weather !== "cloudy" && weather !== "fog" && weather !== "storm" ? (
        <>
          {stars.map((s, i) => (
            <span key={i} className={"absolute rounded-full bg-white " + (calm ? "" : "sky-twinkle")} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.r * 2, height: s.r * 2, animationDelay: `${s.d}s`, opacity: 0.8 }} />
          ))}
          {phase > 0.03 && phase < 0.97 ? <Moon phase={phase} /> : null}
          {shower && !calm ? [0, 1, 2].map((i) => <span key={i} className="sky-meteor absolute h-px w-24" style={{ top: `${8 + i * 14}%`, left: `${20 + i * 25}%`, animationDelay: `${i * 2.3}s` }} />) : null}
        </>
      ) : null}
      {(time === "day" || time === "golden") && weather === "clear" ? <span className="absolute -top-16 -right-16 size-56 rounded-full" style={{ background: "radial-gradient(circle, rgba(255,244,200,0.95) 0%, rgba(255,230,160,0.35) 35%, transparent 70%)" }} /> : null}
      {weather === "cloudy" || weather === "rain" || weather === "storm" || weather === "snow" ? (
        <>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={"absolute rounded-full blur-2xl " + (calm ? "" : windy ? "sky-drift-fast" : "sky-drift")}
              style={{ top: `${i * 16 - 6}%`, left: `${(i * 37) % 80 - 20}%`, width: "70%", height: 90, background: dark || weather !== "cloudy" ? "rgba(120,128,150,0.55)" : "rgba(255,255,255,0.7)", animationDelay: `${-i * 9}s` }}
            />
          ))}
        </>
      ) : null}
      {weather === "fog" ? <span className={"absolute inset-x-[-20%] top-1/4 h-1/2 bg-white/60 blur-3xl " + (calm ? "" : "sky-drift")} /> : null}
      {(weather === "rain" || weather === "storm") && !calm ? <span className={"sky-rain absolute inset-0 " + (windy ? "sky-rain-wind" : "")} /> : null}
      {weather === "storm" && !calm ? <span className="sky-lightning absolute inset-0 bg-white" /> : null}
      {weather === "snow" ? (
        <>
          {!calm ? Array.from({ length: 34 }, (_, i) => <span key={i} className="sky-flake absolute rounded-full bg-white" style={{ left: `${(i * 29) % 100}%`, width: 3 + (i % 3), height: 3 + (i % 3), animationDelay: `${-(i * 0.47) % 8}s`, animationDuration: `${6 + (i % 5)}s` }} />) : null}
          {/* Snow piling up along the bottom. */}
          <span className="absolute inset-x-0 bottom-0 h-5 rounded-t-[60%] bg-white/90" />
        </>
      ) : null}
      {leaves ? ["🍂", "🍁", "🍂", "🍁", "🍂"].map((leaf, i) => <span key={i} className="sky-leaf absolute text-sm" style={{ left: `${(i * 23 + 5) % 100}%`, animationDelay: `${-i * 2.6}s` }}>{leaf}</span>) : null}
      {label ? <span className="absolute top-1.5 left-1/2 -translate-x-1/2 rounded-full bg-black/25 px-2 py-0.5 text-[10px] text-white/90">{label}</span> : null}
    </div>
  );
}

export function ChatSky({ me, them }: { me: { lat: number; lon: number }; them?: { lat: number; lon: number; name: string } | null }) {
  const calm = useMemo(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches, []);
  return (
    <div aria-hidden className="chat-sky pointer-events-none absolute inset-0 -z-10 flex" data-testid="chat-sky">
      {them ? <SkyHalf lat={them.lat} lon={them.lon} label={`${them.name}'s sky`} calm={calm} /> : null}
      {them ? <span className="w-px bg-white/40" /> : null}
      <SkyHalf lat={me.lat} lon={me.lon} label={them ? "Your sky" : undefined} calm={calm} />
    </div>
  );
}
