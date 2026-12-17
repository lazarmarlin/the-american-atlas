// The conversation's weather (src/lib/chat-weather.ts): a small chip over the chat; tap it for the
// forecast and the week.
import { useEffect, useMemo, useState } from "react";
import { chatWeather, climate, forecast, WEATHER, weatherLook, type Beat } from "@/lib/chat-weather";

export function ChatWeatherChip({ beats }: { beats: Beat[] }) {
  const [open, setOpen] = useState(false);
  // Weather changes with the clock too (a quiet half hour turns calm), not only with new messages.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const weather = useMemo(() => chatWeather(beats, now), [beats, now]);
  const info = weatherLook(weather, new Date(now));
  return (
    <div className="relative">
      <button
        type="button"
        data-testid="chat-weather"
        data-weather={weather}
        aria-label={`Conversation weather: ${info.name}`}
        onClick={() => setOpen((v) => !v)}
        className="grid size-9 place-items-center rounded-full text-lg active:bg-elevated"
      >
        <span aria-hidden>{info.icon}</span>
      </button>
      {open ? <WeatherCard beats={beats} now={now} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

const NOTE_SEEN = "atlas-weather-note-seen";

function WeatherCard({ beats, now, onClose }: { beats: Beat[]; now: number; onClose: () => void }) {
  const weather = chatWeather(beats, now);
  const info = weatherLook(weather, new Date(now));
  const week = climate(beats, now);
  // The line about how it's worked out: until you've said you got it.
  const [noteSeen, setNoteSeen] = useState(() => {
    try {
      return localStorage.getItem(NOTE_SEEN) === "1";
    } catch {
      return false;
    }
  });
  const line = forecast(beats);
  return (
    <>
      <button type="button" aria-label="Close" className="fixed inset-0 z-[60] cursor-default" onClick={onClose} />
      <div role="dialog" aria-label="Conversation weather" className="absolute top-full right-0 z-[61] mt-1 w-64 rounded-2xl border border-line bg-bg p-3 shadow-xl">
        <div className="flex items-center gap-2.5">
          <span className="text-3xl" aria-hidden>
            {info.icon}
          </span>
          <div className="min-w-0">
            <p className="font-serif text-lg leading-tight">{info.name}</p>
            <p className="text-xs text-muted">{info.line}</p>
          </div>
        </div>
        {line ? <p className="mt-2 text-sm">{line}</p> : null}
        <p className="mt-3 text-[11px] font-medium tracking-wide text-faint uppercase">This week</p>
        <div className="mt-1 grid grid-cols-7 text-center">
          {week.map((d, i) => (
            <div key={i} className="flex flex-col items-center gap-0.5">
              <span className="text-base" aria-label={d.weather ? WEATHER[d.weather].name : "Quiet"}>
                {d.weather ? WEATHER[d.weather].icon : "·"}
              </span>
              <span className="text-[10px] text-faint">{d.day}</span>
            </div>
          ))}
        </div>
        {noteSeen ? null : (
          <div className="mt-2 flex items-start gap-2">
            <p className="flex-1 text-[11px] text-faint">Worked out on your phone from when messages come and how long they are, never what they say.</p>
            <button
              type="button"
              onClick={() => {
                setNoteSeen(true);
                try {
                  localStorage.setItem(NOTE_SEEN, "1");
                } catch {
                  /* fine: it shows again next time */
                }
              }}
              className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] text-muted active:bg-elevated"
            >
              Got it
            </button>
          </div>
        )}
      </div>
    </>
  );
}
